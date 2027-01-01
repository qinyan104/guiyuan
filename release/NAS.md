# NAS / 小主机部署指南

给不写代码的人看的：一台常开的 NAS、小主机或旧电脑，把归源跑起来，家里人在浏览器里就能一起修谱。

> 全程只用复制粘贴，不需要懂 Docker，也不需要装 Java、Node.js、MySQL。
> 更完整的变量说明、更新与回滚见 [release/README.md](README.md)。

## 你需要准备什么

1. 一台常开的机器（群晖 / 威联通 / 绿联等 NAS，或者一台小主机、旧电脑都行），装好 **Docker**（群晖在「套件中心」搜 Container Manager，其他系统装 Docker Desktop 或 Docker Engine）。
2. 大约 2 GB 空闲内存、5 GB 空闲磁盘。
3. 能在这台机器上打开终端（群晖：Container Manager → 终端机，或者用 SSH 登录）。

## 第 1 步：把归源放到机器上

```bash
git clone https://github.com/qinyan104/guiyuan.git
cd guiyuan
```

如果这台机器上没有 `git`：在电脑上打开仓库首页 → 绿色 **Code** 按钮 → **Download ZIP**，解压后把整个文件夹传到 NAS 上，再进入这个文件夹。

## 第 2 步：生成配置文件

```bash
cp release/.env.example release/.env
```

打开 `release/.env`，只改下面这几行（其余保持默认）：

```text
# 数据库密码（自己起一个，不要用示例里的）
MYSQL_ROOT_PASSWORD=换成你自己的密码
MYSQL_PASSWORD=换成你自己的密码

# 一串随机字符，至少 32 位；可以随便敲 64 个字母数字
JWT_SECRET=换成你自己的64位随机字符串

# 你访问归源时浏览器地址栏里的地址，结尾不要带斜杠
APP_CORS_ALLOWED_ORIGINS=http://192.168.1.10:5173

# 首次启动的管理员密码（8–100 位，必须同时有大写字母、小写字母和数字）
INITIAL_ADMIN_PASSWORD=换成你的管理员密码

# 用官方预构建镜像，不用在 NAS 上编译
BACKEND_IMAGE=ghcr.io/qinyan104/guiyuan-backend:latest
FRONTEND_IMAGE=ghcr.io/qinyan104/guiyuan-frontend:latest
```

如果只是在家里局域网用、没有 HTTPS，把这一行也改掉：

```text
APP_SECURE_COOKIE=false
```

再把「只监听本机」改成「局域网可访问」：

```text
GUIYUAN_BIND_HOST=0.0.0.0
```

> 想固定版本：把镜像地址里的 `latest` 换成仓库提交记录里的完整提交 SHA，避免以后 `pull` 到新版本。

## 第 3 步：拉镜像并启动

```bash
docker compose --env-file release/.env -f release/docker-compose.deploy.yml pull
docker compose --env-file release/.env -f release/docker-compose.deploy.yml up -d
```

第一次会下载几个镜像，几分钟就好。完成后确认状态都是 `healthy`：

```bash
docker compose --env-file release/.env -f release/docker-compose.deploy.yml ps
```

## 第 4 步：打开浏览器

在同一局域网的电脑或手机浏览器里打开：

```text
http://<NAS的IP>:5173
```

用管理员用户名 `root` 和你在 `INITIAL_ADMIN_PASSWORD` 里填的密码登录，然后新建族谱、录人物，或者导入已有的 GEDCOM / JSON 数据。

## 第 5 步：备份（重要）

族谱和照片都在两个 Docker 卷里，备份就是整卷备份。仓库里带了脚本：

```bash
bash release/backup-volumes.sh
```

还原前会校验备份完整性。完整命令与恢复步骤见 [release/README.md](README.md) 的「数据与备份」一节。

## 常见问题

**端口 5173 被占用**：改 `release/.env` 里的 `GUIYUAN_BIND_HOST` 后面的端口映射，或先停掉占用 5173 的程序。

**手机能看吗**：能。归源在手机浏览器里可以打开只读查看；如果要发给不在家里的族人，用「出版导出 → 自包含 HTML」导出加密离线网页，发到家族微信群，对方点开就能看，不需要联网。

**想让外网也能访问**：请走 HTTPS 反向代理（Nginx / Caddy 等），把 `APP_CORS_ALLOWED_ORIGINS` 改成你的域名，`APP_SECURE_COOKIE` 保持 `true`。直接暴露 5173 端口不安全。

**升级到新版本**：

```bash
git pull
docker compose --env-file release/.env -f release/docker-compose.deploy.yml pull
docker compose --env-file release/.env -f release/docker-compose.deploy.yml up -d
```

**数据会不会被上传**：不会。归源没有任何云端服务，所有数据只存在你自己机器的 Docker 卷里。
