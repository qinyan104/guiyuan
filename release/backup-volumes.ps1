# Keep this script ASCII-only for Windows PowerShell 5.1.
[CmdletBinding()]
param(
    [ValidateSet("Backup", "Verify")]
    [string]$Action = "Backup",
    [string]$Path = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$composeArgs = @("compose", "--env-file", "release/.env", "-f", "release/docker-compose.yml")
$volumeMap = [ordered]@{
    "mysql-data.tar.gz" = "guiyuan_mysql-data"
    "uploads.tar.gz" = "guiyuan_backend-uploads"
}

function Invoke-Docker {
    param([string[]]$Arguments)
    & docker @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Docker command failed with exit code ${LASTEXITCODE}: docker $($Arguments -join ' ')"
    }
}

function Test-Archive {
    param([string]$ArchivePath)
    & tar -tzf $ArchivePath *>$null
    if ($LASTEXITCODE -ne 0) {
        throw "Archive is unreadable or incomplete: $ArchivePath"
    }
}

function Verify-BackupDirectory {
    param([string]$BackupPath)
    $sumsPath = Join-Path $BackupPath "SHA256SUMS"
    if (-not (Test-Path -LiteralPath $sumsPath -PathType Leaf)) {
        throw "SHA256SUMS is missing: $sumsPath"
    }
    $sumLines = Get-Content -LiteralPath $sumsPath
    foreach ($archiveName in $volumeMap.Keys) {
        $sumLine = $sumLines | Where-Object { $_ -match ("^([0-9a-fA-F]{64})\s+\*?" + [regex]::Escape($archiveName) + "$") } | Select-Object -First 1
        if (-not $sumLine) {
            throw "Checksum entry is missing: $archiveName"
        }
        $expectedHash = [regex]::Match($sumLine, "^([0-9a-fA-F]{64})").Groups[1].Value.ToLowerInvariant()
        $archivePath = Join-Path $BackupPath $archiveName
        if (-not (Test-Path -LiteralPath $archivePath -PathType Leaf)) {
            throw "Backup archive is missing: $archivePath"
        }
        $actualHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualHash -ne $expectedHash) {
            throw "SHA-256 mismatch: $archiveName"
        }
        Test-Archive -ArchivePath $archivePath
    }
    Write-Host "Backup verified: $BackupPath"
}

try {
    Push-Location $repoRoot
    try {
        if ($Action -eq "Verify") {
            if ([string]::IsNullOrWhiteSpace($Path)) {
                throw "Specify -Path with a backup directory when using -Action Verify."
            }
            Verify-BackupDirectory -BackupPath (Resolve-Path -LiteralPath $Path).Path
            return
        }

        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
            throw "Docker CLI was not found."
        }
        if (-not (Test-Path -LiteralPath "release/.env" -PathType Leaf)) {
            throw "release/.env is missing."
        }
        Invoke-Docker -Arguments ($composeArgs + @("config", "--quiet"))

        foreach ($volumeName in $volumeMap.Values) {
            Invoke-Docker -Arguments @("volume", "inspect", $volumeName)
        }
        $runningBefore = @(& docker @composeArgs ps --services --filter status=running)
        if ($LASTEXITCODE -ne 0) {
            throw "Could not read the running Compose services."
        }

        $backupRoot = Join-Path $repoRoot "release/backups"
        New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
        $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
        $backupPath = Join-Path $backupRoot "guiyuan-$stamp"
        if (Test-Path -LiteralPath $backupPath) {
            throw "Backup directory already exists: $backupPath"
        }
        $stagingPath = Join-Path $backupRoot (".staging-" + [guid]::NewGuid().ToString("N"))
        New-Item -ItemType Directory -Path $stagingPath | Out-Null
        $servicesStopped = $false
        try {
            if ($runningBefore.Count -gt 0) {
                Invoke-Docker -Arguments ($composeArgs + @("stop"))
                $servicesStopped = $true
            }

            $mountArg = "${stagingPath}:/backup"
            Invoke-Docker -Arguments @(
                "run", "--rm", "-v", "guiyuan_mysql-data:/data:ro", "-v", $mountArg,
                "alpine:3.20", "sh", "-ec", "tar -czf /backup/mysql-data.tar.gz -C /data . && tar -tzf /backup/mysql-data.tar.gz > /dev/null"
            )
            Invoke-Docker -Arguments @(
                "run", "--rm", "-v", "guiyuan_backend-uploads:/data:ro", "-v", $mountArg,
                "alpine:3.20", "sh", "-ec", "tar -czf /backup/uploads.tar.gz -C /data . && tar -tzf /backup/uploads.tar.gz > /dev/null"
            )

            $sumLines = @()
            foreach ($archiveName in $volumeMap.Keys) {
                $archivePath = Join-Path $stagingPath $archiveName
                if (-not (Test-Path -LiteralPath $archivePath -PathType Leaf)) {
                    throw "Docker did not produce the expected archive: $archiveName"
                }
                Test-Archive -ArchivePath $archivePath
                $hash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
                $sumLines += "$hash  $archiveName"
            }
            [System.IO.File]::WriteAllLines(
                (Join-Path $stagingPath "SHA256SUMS"),
                [string[]]$sumLines,
                (New-Object System.Text.UTF8Encoding -ArgumentList (,$false))
            )
            $info = "createdAtUtc=$([DateTime]::UtcNow.ToString('o'))`ncomposeFile=release/docker-compose.yml`n"
            [System.IO.File]::WriteAllText(
                (Join-Path $stagingPath "backup-info.txt"),
                $info,
                (New-Object System.Text.UTF8Encoding -ArgumentList (,$false))
            )
            Move-Item -LiteralPath $stagingPath -Destination $backupPath
            Write-Host "Backup created and verified: $backupPath"
        }
        finally {
            if (Test-Path -LiteralPath $stagingPath) {
                Remove-Item -LiteralPath $stagingPath -Recurse -Force
            }
            if ($servicesStopped -and $runningBefore.Count -gt 0) {
                Invoke-Docker -Arguments ($composeArgs + @("start") + $runningBefore)
            }
        }
    }
    finally {
        Pop-Location
    }
}
catch {
    Write-Error $_
    exit 1
}
