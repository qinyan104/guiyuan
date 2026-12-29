package com.genealogy.server.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

@Service
public class BackupService {

    private static final long PROCESS_TIMEOUT_MINUTES = 10;
    private static final Pattern DB_NAME_PATTERN = Pattern.compile("[a-zA-Z0-9_][a-zA-Z0-9_$-]*");
    private static final Pattern FORBIDDEN_CLIENT_CMD_PATTERN = Pattern.compile(
            "^\\s*(\\\\[!.a-zA-Z]|system\\b|source\\b|tee\\b)", Pattern.CASE_INSENSITIVE);
    private static final Pattern FORBIDDEN_SQL_PATTERN = Pattern.compile(
            "(?i)\\b(INTO\\s+(OUTFILE|DUMPFILE)|LOAD\\s+DATA\\b|LOAD_FILE\\s*\\(|(CREATE|ALTER|DROP)\\s+USER\\b|DROP\\s+DATABASE\\b|GRANT\\s+\\w+)");

    private final String datasourceUrl;
    private final String datasourceUsername;
    private final String datasourcePassword;

    public BackupService(
            @Value("${spring.datasource.url}") String datasourceUrl,
            @Value("${spring.datasource.username}") String datasourceUsername,
            @Value("${spring.datasource.password}") String datasourcePassword) {
        this.datasourceUrl = datasourceUrl;
        this.datasourceUsername = datasourceUsername;
        this.datasourcePassword = datasourcePassword;
    }

    public BackupResult runBackup() throws IOException, InterruptedException {
        String dbName = extractDbName(datasourceUrl);
        String host = extractHost(datasourceUrl);
        int port = extractPort(datasourceUrl);

        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss"));
        String filename = "genealogy_backup_" + timestamp + ".sql";
        Path backupFile = Files.createTempFile("genealogy_backup_", ".sql");
        Path errorFile = Files.createTempFile("genealogy_backup_", ".err");

        try {
            ProcessBuilder pb = new ProcessBuilder(
                    "mysqldump",
                    "--protocol=TCP",
                    "-h" + host,
                    "-P" + port,
                    "-u" + datasourceUsername,
                    "--default-character-set=utf8mb4",
                    "--single-transaction",
                    "--no-tablespaces",
                    "--routines",
                    "--triggers",
                    "--",
                    dbName
            );
            pb.environment().put("MYSQL_PWD", datasourcePassword);
            pb.redirectOutput(backupFile.toFile());
            pb.redirectError(errorFile.toFile());

            Process process = pb.start();
            int exitCode = waitForProcess(process, "备份");
            if (exitCode != 0) {
                String errorOutput = Files.readString(errorFile);
                throw new IOException("数据库备份失败 (exit " + exitCode + "): " + errorOutput);
            }

            Files.deleteIfExists(errorFile);
            InputStream inputStream = Files.newInputStream(backupFile, StandardOpenOption.READ, StandardOpenOption.DELETE_ON_CLOSE);
            return new BackupResult(filename, inputStream, exitCode);
        } catch (Throwable e) {
            try {
                Files.deleteIfExists(backupFile);
                Files.deleteIfExists(errorFile);
            } catch (IOException ignored) {
                // ignore cleanup failure so the original exception surfaces
            }
            throw e;
        }
    }

    public record BackupResult(String filename, InputStream inputStream, int exitCode) {}

    String extractDbName(String url) {
        validateJdbcUrl(url);
        String afterScheme = url.substring(url.indexOf("://") + 3);
        int slash = afterScheme.indexOf('/');
        if (slash < 0) {
            throw new IllegalArgumentException("无效的 JDBC URL 格式");
        }
        String remainder = afterScheme.substring(slash + 1);
        int q = remainder.indexOf('?');
        String dbName = q >= 0 ? remainder.substring(0, q) : remainder;
        if (dbName.isEmpty() || !DB_NAME_PATTERN.matcher(dbName).matches()) {
            throw new IllegalArgumentException("无效的数据库名称");
        }
        return dbName;
    }

    String extractHost(String url) {
        validateJdbcUrl(url);
        String afterScheme = url.substring(url.indexOf("://") + 3);
        int c = afterScheme.indexOf(':');
        int s = afterScheme.indexOf('/');
        String host = c > 0 && c < s ? afterScheme.substring(0, c) : afterScheme.substring(0, s);
        if (!host.matches("[\\w.-]+")) {
            throw new IllegalArgumentException("无效的主机名: " + host);
        }
        return host;
    }

    int extractPort(String url) {
        validateJdbcUrl(url);
        String afterScheme = url.substring(url.indexOf("://") + 3);
        int c = afterScheme.indexOf(':');
        int s = afterScheme.indexOf('/');
        if (c > 0 && c < s) {
            String portStr = afterScheme.substring(c + 1, s);
            if (!portStr.matches("\\d+")) {
                throw new IllegalArgumentException("无效的端口号: " + portStr);
            }
            return Integer.parseInt(portStr);
        }
        return 3306;
    }

    void validateJdbcUrl(String url) {
        if (url == null || !url.startsWith("jdbc:mysql://")) {
            throw new IllegalArgumentException("无效的 JDBC URL 格式");
        }
    }

    public void restoreDatabase(InputStream sqlStream) throws IOException, InterruptedException {
        String dbName = extractDbName(datasourceUrl);
        String host = extractHost(datasourceUrl);
        int port = extractPort(datasourceUrl);
        Path errorFile = Files.createTempFile("genealogy_restore_", ".err");

        try {
            java.util.List<String> cmd = new java.util.ArrayList<>();
            cmd.add("mysql");
            if (supportsSandboxFlag()) {
                cmd.add("--sandbox");
            }
            cmd.add("--local-infile=0");
            cmd.add("--protocol=TCP");
            cmd.add("-h" + host);
            cmd.add("-P" + port);
            cmd.add("-u" + datasourceUsername);
            cmd.add("--default-character-set=utf8mb4");
            cmd.add("--");
            cmd.add(dbName);
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.environment().put("MYSQL_PWD", datasourcePassword);
            pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            pb.redirectError(errorFile.toFile());

            Process process = pb.start();
            try (var stdin = process.getOutputStream()) {
                copyAndValidateSql(sqlStream, stdin);
            }
            int exitCode = waitForProcess(process, "还原");
            if (exitCode != 0) {
                String errorOutput = Files.readString(errorFile);
                throw new IOException("数据库还原失败 (exit " + exitCode + "): " + errorOutput);
            }
        } finally {
            Files.deleteIfExists(errorFile);
        }
    }

    private volatile Boolean sandboxFlagSupported;

    boolean supportsSandboxFlag() {
        Boolean cached = sandboxFlagSupported;
        if (cached != null) {
            return cached;
        }
        boolean supported = false;
        try {
            Process p = new ProcessBuilder("mysql", "--help")
                    .redirectErrorStream(true)
                    .start();
            String output = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            p.waitFor(5, TimeUnit.SECONDS);
            supported = output.contains("--sandbox");
        } catch (IOException | InterruptedException ignored) {
            supported = false;
        }
        sandboxFlagSupported = supported;
        return supported;
    }

    void copyAndValidateSql(InputStream sqlStream, OutputStream target) throws IOException {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(sqlStream, StandardCharsets.UTF_8));
             BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(target, StandardCharsets.UTF_8))) {
            String line;
            long lineNo = 0;
            while ((line = reader.readLine()) != null) {
                lineNo++;
                if (FORBIDDEN_CLIENT_CMD_PATTERN.matcher(line).find()) {
                    throw new IllegalArgumentException("备份文件第 " + lineNo + " 行包含禁止的客户端元命令");
                }
                if (FORBIDDEN_SQL_PATTERN.matcher(line).find()) {
                    throw new IllegalArgumentException("备份文件第 " + lineNo + " 行包含禁止的高危 SQL 语句");
                }
                writer.write(line);
                writer.write('\n');
            }
            writer.flush();
        }
    }

    private int waitForProcess(Process process, String operation) throws IOException, InterruptedException {
        try {
            boolean finished = process.waitFor(PROCESS_TIMEOUT_MINUTES, TimeUnit.MINUTES);
            if (!finished) {
                process.destroy();
                if (!process.waitFor(5, TimeUnit.SECONDS)) {
                    process.destroyForcibly();
                }
                throw new IOException("数据库" + operation + "进程超时");
            }
            return process.exitValue();
        } catch (InterruptedException e) {
            process.destroyForcibly();
            throw e;
        }
    }
}
