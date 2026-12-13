#!/usr/bin/env bash
set -Eeuo pipefail
export LC_ALL=C

WEB_PORT=5173
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
PROJECT_ROOT=$(dirname -- "$SCRIPT_DIR")
ENV_FILE="$PROJECT_ROOT/release/.env"

usage() {
  printf '用法：%s [--check]\n' "$(basename -- "$0")"
  printf '  --check  只检查 Docker、环境配置和 Compose，不启动容器（首次运行仍会生成 release/.env）。\n'
}

die() {
  printf '错误：%s\n' "$1" >&2
  exit 1
}

if [[ $# -gt 1 ]]; then
  usage >&2
  exit 2
fi
CHECK_ONLY=0
if [[ $# -eq 1 ]]; then
  if [[ "$1" == "--check" ]]; then
    CHECK_ONLY=1
  else
    usage >&2
    exit 2
  fi
fi

[[ -f "$PROJECT_ROOT/release/docker-compose.yml" ]] || die '找不到 release/docker-compose.yml，请从完整仓库运行此脚本。'
cd "$PROJECT_ROOT"

random_hex() {
  local byte_count="$1"
  local result
  if ! result=$(od -An -N"$byte_count" -tx1 /dev/urandom | tr -d '[:space:]'); then
    die '无法读取系统安全随机数生成器。'
  fi
  [[ "$result" =~ ^[0-9a-f]+$ ]] || die '系统安全随机数生成失败。'
  printf '%s' "$result"
}

ensure_environment_file() {
  if [[ -f "$ENV_FILE" ]]; then
    printf '使用现有环境配置：%s\n' "$ENV_FILE"
    return
  fi
  [[ ! -L "$ENV_FILE" ]] || die 'release/.env 是失效的符号链接，请先修复后重试。'

  local root_password database_password jwt_secret initial_admin_password
  root_password=$(random_hex 32)
  database_password=$(random_hex 32)
  jwt_secret=$(random_hex 32)
  initial_admin_password="$(random_hex 32)aA7"
  [[ ${#jwt_secret} -ge 48 ]] || die 'JWT_SECRET 随机值长度不足，未创建环境配置。'

  if ! (
    umask 077
    cat > "$ENV_FILE" <<EOF
# 由 quick-start.sh 安全生成；请限制访问并妥善备份此文件。
MYSQL_ROOT_PASSWORD=$root_password
MYSQL_DATABASE=genealogy
MYSQL_USER=genealogy
MYSQL_PASSWORD=$database_password
JWT_SECRET=$jwt_secret
INITIAL_ADMIN_PASSWORD=$initial_admin_password
APP_CORS_ALLOWED_ORIGINS=http://localhost:5173
APP_SECURE_COOKIE=true
EOF
  ); then
    die '无法写入 release/.env，请检查目录权限。'
  fi
  chmod 600 "$ENV_FILE" || die '无法限制 release/.env 的文件权限。'
  printf '已生成环境配置：%s（密钥不会显示在控制台）\n' "$ENV_FILE"
}

read_env_value() {
  local wanted="$1"
  local value
  value=$(awk -v wanted="$wanted" '
    {
      line = $0
      sub(/^[[:space:]]+/, "", line)
      if (line == "" || substr(line, 1, 1) == "#") next
      separator = index(line, "=")
      if (separator == 0) next
      name = substr(line, 1, separator - 1)
      gsub(/[[:space:]]/, "", name)
      if (name == wanted) {
        result = substr(line, separator + 1)
        found = 1
      }
    }
    END { if (found) print result }
  ' "$ENV_FILE")
  case "$value" in
    \"*\") value=${value#\"}; value=${value%\"} ;;
    \'*\') value=${value#\'}; value=${value%\'} ;;
  esac
  printf '%s' "$value"
}

validate_environment_file() {
  local key value
  for key in MYSQL_ROOT_PASSWORD MYSQL_DATABASE MYSQL_USER MYSQL_PASSWORD JWT_SECRET APP_CORS_ALLOWED_ORIGINS INITIAL_ADMIN_PASSWORD; do
    value=$(read_env_value "$key")
    [[ -n "$value" ]] || die "release/.env 缺少必填项 $key；请补全后重试。"
  done

  local jwt_secret jwt_bytes initial_admin_password
  jwt_secret=$(read_env_value JWT_SECRET)
  jwt_bytes=$(printf '%s' "$jwt_secret" | wc -c | tr -d '[:space:]')
  [[ "$jwt_bytes" =~ ^[0-9]+$ && "$jwt_bytes" -ge 32 ]] || die 'release/.env 中的 JWT_SECRET 少于 32 个 UTF-8 字节，请更换为至少 32 字节的随机值。'

  initial_admin_password=$(read_env_value INITIAL_ADMIN_PASSWORD)
  [[ ${#initial_admin_password} -ge 8 && ${#initial_admin_password} -le 100 && "$initial_admin_password" =~ [a-z] && "$initial_admin_password" =~ [A-Z] && "$initial_admin_password" =~ [0-9] ]] || die 'release/.env 中的 INITIAL_ADMIN_PASSWORD 必须为 8–100 位，并同时包含大小写字母和数字。'
}

check_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    die '未找到 Docker。请安装 Docker Engine 和 Compose 插件（Windows/macOS 请安装并启动 Docker Desktop）后重试。'
  fi
  if ! docker compose version >/dev/null 2>&1; then
    die '未找到 docker compose。请安装 Docker Compose v2；Windows/macOS 用户请更新 Docker Desktop。'
  fi
  if ! docker info >/dev/null 2>&1; then
    die 'Docker 守护进程尚未运行。Linux 可运行 sudo systemctl start docker；Windows/macOS 请启动 Docker Desktop 并等待就绪。'
  fi
}

port_is_in_use() {
  if command -v ss >/dev/null 2>&1; then
    ss -H -ltn 2>/dev/null | awk -v port="$WEB_PORT" '$4 ~ (":" port "$") { found = 1 } END { exit !found }'
  elif command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$WEB_PORT" -sTCP:LISTEN >/dev/null 2>&1
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$WEB_PORT") >/dev/null 2>&1
  fi
}

ensure_environment_file
validate_environment_file
check_docker

if port_is_in_use; then
  die "本机端口 $WEB_PORT 已被占用。请停止占用该端口的程序，再重新运行。"
fi

if ! docker compose --env-file release/.env -f release/docker-compose.yml config --quiet; then
  die 'Compose 配置校验失败。请检查 release/.env 和 Docker Compose 版本。'
fi

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  printf '检查通过：Docker、Compose、release/.env、Compose 配置和端口 %s 均已验证；未启动容器。\n' "$WEB_PORT"
  exit 0
fi

if ! docker compose --env-file release/.env -f release/docker-compose.yml up --build -d; then
  die '容器启动失败。请检查上方错误信息后重试。'
fi

cat <<'STARTED'

归源已启动：http://localhost:5173
全新安装的管理员用户名为 root；初始密码保存在 release/.env 的 INITIAL_ADMIN_PASSWORD 中。请在本机查看并妥善保管，脚本不会输出密码。
停止服务（保留数据）：docker compose --env-file release/.env -f release/docker-compose.yml down

完整备份（先停服，归档完成后再启动）：
  mkdir -p release/backups
  docker compose --env-file release/.env -f release/docker-compose.yml down
  docker run --rm -v guiyuan_mysql-data:/data:ro -v "$PWD/release/backups:/backup" alpine sh -c 'tar -czf /backup/mysql-data.tar.gz -C /data .'
  docker run --rm -v guiyuan_backend-uploads:/data:ro -v "$PWD/release/backups:/backup" alpine sh -c 'tar -czf /backup/uploads.tar.gz -C /data .'
  docker compose --env-file release/.env -f release/docker-compose.yml up -d
请将 release/.env 和 release/backups 中的文件安全地复制到异地存储。
STARTED
