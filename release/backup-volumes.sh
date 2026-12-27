#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
PROJECT_ROOT=$(dirname -- "$SCRIPT_DIR")
COMPOSE_ARGS=(compose --env-file release/.env -f release/docker-compose.yml)
BACKUP_ROOT="$PROJECT_ROOT/release/backups"

usage() {
  printf 'Usage: %s backup | verify BACKUP_DIRECTORY\n' "$(basename -- "$0")"
}

die() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print tolower($1)}'
  else
    die 'Neither sha256sum nor shasum is available.'
  fi
}

verify_backup() {
  local backup_dir="$1" archive expected actual name
  [[ -d "$backup_dir" ]] || die "Backup directory not found: $backup_dir"
  [[ -f "$backup_dir/SHA256SUMS" ]] || die "SHA256SUMS is missing: $backup_dir"
  for name in mysql-data.tar.gz uploads.tar.gz; do
    archive="$backup_dir/$name"
    [[ -f "$archive" ]] || die "Backup archive is missing: $archive"
    expected=$(awk -v wanted="$name" '{sub(/\r$/, "", $2)} $2 == wanted || $2 == "*" wanted {print tolower($1); exit}' "$backup_dir/SHA256SUMS")
    [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || die "Checksum entry is missing or invalid: $name"
    actual=$(sha256_file "$archive")
    [[ "$actual" == "$expected" ]] || die "SHA-256 mismatch: $name"
    tar -tzf "$archive" >/dev/null || die "Archive is unreadable or incomplete: $name"
  done
  printf 'Backup verified: %s\n' "$backup_dir"
}

if [[ $# -lt 1 || $# -gt 2 ]]; then
  usage >&2
  exit 2
fi
ACTION="$1"
if [[ "$ACTION" == verify ]]; then
  [[ $# -eq 2 ]] || { usage >&2; exit 2; }
  verify_backup "$2"
  exit 0
fi
[[ "$ACTION" == backup && $# -eq 1 ]] || { usage >&2; exit 2; }

cd "$PROJECT_ROOT"
[[ -f release/.env ]] || die 'release/.env is missing.'
command -v docker >/dev/null 2>&1 || die 'Docker CLI was not found.'
docker compose version >/dev/null 2>&1 || die 'Docker Compose v2 was not found.'
docker "${COMPOSE_ARGS[@]}" config --quiet || die 'Compose configuration validation failed.'
docker volume inspect guiyuan_mysql-data >/dev/null || die 'MySQL data volume was not found.'
docker volume inspect guiyuan_backend-uploads >/dev/null || die 'Uploads volume was not found.'

running_output=$(docker "${COMPOSE_ARGS[@]}" ps --services --filter status=running) || die 'Could not read running Compose services.'
running_services=()
while IFS= read -r service; do
  [[ -n "$service" ]] && running_services+=("$service")
done <<< "$running_output"

mkdir -p "$BACKUP_ROOT"
stamp=$(date -u '+%Y%m%d-%H%M%S')
backup_dir="$BACKUP_ROOT/guiyuan-$stamp"
[[ ! -e "$backup_dir" ]] || die "Backup directory already exists: $backup_dir"
staging_dir=$(mktemp -d "$BACKUP_ROOT/.staging-XXXXXX")
services_stopped=0
finish() {
  local exit_code=$?
  trap - EXIT
  rm -rf -- "$staging_dir"
  if [[ "$services_stopped" -eq 1 && ${#running_services[@]} -gt 0 ]]; then
    if ! docker "${COMPOSE_ARGS[@]}" start "${running_services[@]}"; then
      printf 'Error: backup finished, but previously running services could not be restarted.\n' >&2
      exit_code=1
    fi
  fi
  exit "$exit_code"
}
trap finish EXIT

if [[ ${#running_services[@]} -gt 0 ]]; then
  docker "${COMPOSE_ARGS[@]}" stop
  services_stopped=1
fi

docker run --rm -v guiyuan_mysql-data:/data:ro -v "$staging_dir:/backup" alpine:3.20 \
  sh -ec 'tar -czf /backup/mysql-data.tar.gz -C /data . && tar -tzf /backup/mysql-data.tar.gz >/dev/null'
docker run --rm -v guiyuan_backend-uploads:/data:ro -v "$staging_dir:/backup" alpine:3.20 \
  sh -ec 'tar -czf /backup/uploads.tar.gz -C /data . && tar -tzf /backup/uploads.tar.gz >/dev/null'

{
  printf '%s  %s\n' "$(sha256_file "$staging_dir/mysql-data.tar.gz")" mysql-data.tar.gz
  printf '%s  %s\n' "$(sha256_file "$staging_dir/uploads.tar.gz")" uploads.tar.gz
} > "$staging_dir/SHA256SUMS"
printf 'createdAtUtc=%s\ncomposeFile=release/docker-compose.yml\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" > "$staging_dir/backup-info.txt"
verify_backup "$staging_dir"
mv -- "$staging_dir" "$backup_dir"
printf 'Backup created: %s\n' "$backup_dir"
