# Docker 部署说明

使用 Docker Compose 一键部署族谱管理系统，包含 MySQL、后端、前端三个服务。

## 3 分钟零基础自部署指南

先安装并启动 Docker：Windows/macOS 安装 Docker Desktop；Linux 安装 Docker Engine 和 Compose v2 插件。然后在仓库根目录运行：

**Windows PowerShell 5.1：**

```powershell
.\release\quick-start.ps1
# 只检查依赖和配置，不启动容器：
.\release\quick-start.ps1 -CheckOnly
```

如果 Windows 执行策略阻止脚本运行，可仅对此次命令临时绕过：

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\release\quick-start.ps1
```

**Linux/macOS：**

```bash
chmod +x release/quick-start.sh
./release/quick-start.sh
# 只检查依赖和配置，不启动容器：
./release/quick-start.sh --check
```

首次运行会在 `release/.env` 写入随机数据库密码、JWT 密钥和初始管理员密码；脚本不会把密钥打印到终端。全新安装的管理员用户名是 `root`，密码请在本机查看 `release/.env` 中的 `INITIAL_ADMIN_PASSWORD`。妥善保管该文件。启动后访问 <http://localhost:5173>。停止服务使用脚本输出的 `docker compose ... down` 命令（不带 `-v` 会保留数据）。向局域网或公网开放时，请先配置 HTTPS 反向代理，并按站点地址设置 `APP_CORS_ALLOWED_ORIGINS`。

MySQL 数据和上传文件分别保存在 `guiyuan_mysql-data`、`guiyuan_backend-uploads` 两个 Docker 卷中。完整备份与恢复命令见[数据与备份](#6-数据与备份)。常见问题：Docker 未启动时先启动 Docker Desktop 或 Linux Docker 服务；端口 `5173` 被占用时先停止占用程序；首次构建需要下载镜像并编译，失败时查看 Docker 输出后重试。

## 目录内容

```text
release/
  .env.example               # 生产环境变量模板
  .env.dev.example            # 本地 HTTP 开发环境变量模板
  .env                        # 你的生产环境变量（不提交到 Git）
  quick-start.ps1             # Windows 一键自部署
  quick-start.sh              # Linux/macOS 一键自部署
  docker-compose.dev.yml      # 本地 HTTP 开发部署
  docker-compose.yml          # 生产源码部署（本地构建镜像）
  docker-compose.deploy.yml   # 镜像部署（拉取已发布镜像）
  backend.Dockerfile          # 后端镜像构建文件
  frontend.Dockerfile         # 前端镜像构建文件
  nginx.conf                  # Nginx 配置
```

## 1. 准备环境变量

```bash
cp release/.env.example release/.env
```

编辑 `release/.env`，至少修改以下变量：

| 变量 | 说明 | 示例 |
|------|------|------|
| `MYSQL_ROOT_PASSWORD` | MySQL root 密码 | `your-root-password` |
| `MYSQL_PASSWORD` | 应用数据库密码 | `your-db-password` |
| `JWT_SECRET` | JWT 签名密钥（≥32字符） | `openssl rand -base64 64` |
| `APP_CORS_ALLOWED_ORIGINS` | 允许的跨域来源 | 生产 HTTPS 域名 |
| `INITIAL_ADMIN_PASSWORD` | 首次生产启动管理员密码 | 强密码 |
| `APP_SECURE_COOKIE` | Refresh Cookie 安全开关 | `true` |
| `APP_TRUSTED_PROXIES` | 可提供客户端 IP 的反向代理 IP/CIDR，逗号分隔 | `127.0.0.1,::1,172.30.0.10` |

原生启动后端时只信任回环代理。Compose 的后端不对外发布端口，默认网络为 `172.30.0.0/24`，仅信任 Nginx 的固定容器地址 `172.30.0.10`。若该网段与现有网络冲突，同时调整 `GUIYUAN_NETWORK_SUBNET` 和 `GUIYUAN_PROXY_IP`，后端默认信任地址会随之更新。另有可信上游代理时，显式设置 `APP_TRUSTED_PROXIES`，包含 Nginx 地址与上游代理地址，避免把真实客户端所在的整个内网网段列为可信代理。后端从转发链右侧找到最近的非可信地址，不采信客户端伪造的前缀。

从旧版自动分配网络升级时，先用所选 Compose 文件执行一次 `down`（不加 `-v`），再执行 `up --build -d`，以重建网络；数据库和上传文件的数据卷会保留。现有配置只更新代码时无须重复此步骤。

> ⚠️ 不要使用 `.env.example` 中的默认值，特别是 `JWT_SECRET` 和 `INITIAL_ADMIN_PASSWORD`。生产部署必须使用 HTTPS。

## 2. 本地 HTTP 开发

```bash
cp release/.env.dev.example release/.env.dev
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml up --build -d
```

本地开发使用 `APP_SECURE_COOKIE=false`，不要将此配置暴露到公网。

## 3. 源码生产部署（推荐）

适合有完整仓库源码的场景，更新时重新构建镜像。

```bash
docker compose --env-file release/.env -f release/docker-compose.yml up --build -d
```

查看运行状态：

```bash
docker compose --env-file release/.env -f release/docker-compose.yml ps
```

更新：

```bash
git pull
docker compose --env-file release/.env -f release/docker-compose.yml up --build -d
```

发布后请确认所有容器均为 `healthy`，并检查接口：

```bash
docker compose --env-file release/.env -f release/docker-compose.yml ps
curl -fsS http://localhost:5173/api/health
```

停止：

```bash
docker compose --env-file release/.env -f release/docker-compose.yml down
```

## 4. 镜像生产部署

适合已有镜像仓库时使用，不本地编译源码。

先在 `release/.env` 中填写镜像地址：

```text
BACKEND_IMAGE=your-registry/guiyuan-backend:latest
FRONTEND_IMAGE=your-registry/guiyuan-frontend:latest
```

```bash
docker compose --env-file release/.env -f release/docker-compose.deploy.yml pull
docker compose --env-file release/.env -f release/docker-compose.deploy.yml up -d
```

主分支的 ESLint/Biome、前端测试与构建、后端测试和 E2E 全部通过后，CI 才会调用 CD，构建并推送同一提交 SHA 的镜像。CD 不再由推送事件独立触发。

默认只发布镜像。启用自动部署前，需要配置仓库变量 `DEPLOY_ENABLED=true`，以及 `DEPLOY_HOST`、`DEPLOY_USER`、`DEPLOY_KEY` secrets；`DEPLOY_PATH` 可选，默认 `/opt/guiyuan`。手动部署请在 Actions 中运行 **CI**，选择 `main` 分支并将 `deploy` 设为 `true`；手动运行也必须先通过全部检查。

## 5. 访问

部署完成后，浏览器打开：

```
http://localhost:5173
```

**管理员账号：**

生产环境（`SPRING_PROFILES_ACTIVE=production`，Compose 默认）首次启动时，若内置 `root` 仍使用出厂密码 `123456`，后端会要求配置合法的 `INITIAL_ADMIN_PASSWORD`（8–100 位，含大小写字母和数字），否则拒绝启动；配置后首次启动会自动替换默认密码。开发环境沿用 `root / 123456`，启动日志会持续打印安全警告。首次登录后请在「设置 → 登录密码」中修改管理员密码。

> ⚠️ 生产环境禁止使用默认密码，也不要将 `release/.env` 提交到版本库或随镜像分发。

## 6. 数据与备份

- `mysql-data` 卷：数据库数据
- `backend-uploads` 卷：上传的照片文件
- 常规更新或 `down` 不会删除数据；不要对生产数据执行 `down -v`。
- 请将 `release/.env` 和备份放到安全的异地存储。数据库卷备份前先停服，保证文件一致；以下命令从仓库根目录运行。
- 超级管理员还可在「设置 → 数据维护」中在线下载 SQL 备份并上传还原；该功能依赖后端容器内的 `mysqldump`/`mysql` 客户端，不建议替代上述卷级完整备份（上传照片文件需另行备份）。

生产发布使用带提交 SHA 的镜像标签。部署脚本会在更新失败时恢复到旧镜像；不要在发布后手动删除旧镜像，保留至少一个可回滚版本。

Linux/macOS 备份：

```bash
mkdir -p release/backups
BACKUP_DIR="$PWD/release/backups"
docker compose --env-file release/.env -f release/docker-compose.yml down
docker run --rm -v guiyuan_mysql-data:/data:ro -v "$BACKUP_DIR:/backup" alpine sh -c 'tar -czf /backup/mysql-data.tar.gz -C /data .'
docker run --rm -v guiyuan_backend-uploads:/data:ro -v "$BACKUP_DIR:/backup" alpine sh -c 'tar -czf /backup/uploads.tar.gz -C /data .'
docker compose --env-file release/.env -f release/docker-compose.yml up -d
```

Windows PowerShell 备份：

```powershell
New-Item -ItemType Directory -Force release/backups | Out-Null
$backupDir = "$(Get-Location)\release\backups"
docker compose --env-file release/.env -f release/docker-compose.yml down
docker run --rm -v guiyuan_mysql-data:/data:ro -v "${backupDir}:/backup" alpine sh -c "tar -czf /backup/mysql-data.tar.gz -C /data ."
docker run --rm -v guiyuan_backend-uploads:/data:ro -v "${backupDir}:/backup" alpine sh -c "tar -czf /backup/uploads.tar.gz -C /data ."
docker compose --env-file release/.env -f release/docker-compose.yml up -d
```

恢复时先执行 `down` 并确认服务已停止，再把每个备份解压到同名卷；例如 Linux/macOS：

```bash
docker compose --env-file release/.env -f release/docker-compose.yml down
BACKUP_DIR="$PWD/release/backups"
docker run --rm -v guiyuan_mysql-data:/data -v "$BACKUP_DIR:/backup" alpine sh -c 'rm -rf /data/* /data/.[!.]* /data/..?* && tar -xzf /backup/mysql-data.tar.gz -C /data'
docker run --rm -v guiyuan_backend-uploads:/data -v "$BACKUP_DIR:/backup" alpine sh -c 'rm -rf /data/* /data/.[!.]* /data/..?* && tar -xzf /backup/uploads.tar.gz -C /data'
docker compose --env-file release/.env -f release/docker-compose.yml up -d
```

Windows PowerShell 恢复：

```powershell
docker compose --env-file release/.env -f release/docker-compose.yml down
$backupDir = "$(Get-Location)\release\backups"
docker run --rm -v guiyuan_mysql-data:/data -v "${backupDir}:/backup" alpine sh -c "rm -rf /data/* /data/.[!.]* /data/..?* && tar -xzf /backup/mysql-data.tar.gz -C /data"
docker run --rm -v guiyuan_backend-uploads:/data -v "${backupDir}:/backup" alpine sh -c "rm -rf /data/* /data/.[!.]* /data/..?* && tar -xzf /backup/uploads.tar.gz -C /data"
docker compose --env-file release/.env -f release/docker-compose.yml up -d
```

定期在异地存储副本上演练恢复；管理员页面的“下载备份”不能替代数据库与上传文件的完整备份。

## 7. 技术说明

- 后端使用 `eclipse-temurin:17-jre-alpine`，以非 root 用户运行
- 前端通过 Nginx 提供静态站点，已配置 gzip 压缩和安全头
- 所有服务已设置日志轮转（单文件 10MB，保留 3 个）
- 可通过 `JAVA_OPTS` 自定义 JVM 内存参数（默认 `-Xms256m -Xmx512m`）

## 8. 注意事项

- Windows 用户：仓库路径不要包含中文或非 ASCII 字符
- 不要同时运行两套 compose 文件（源码部署和镜像部署互斥）
- 切换部署方式前先停止当前运行的 compose
