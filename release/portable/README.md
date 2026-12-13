# 便携版打包（A 方案）

给非技术用户的免安装 Windows 包：**解压 → 双击 `启动归源.bat` → 浏览器自动打开**。
不需要 Java、MySQL、Docker，也不需要命令行。

## 生成

```bash
node release/portable/build-portable.mjs --build
```

- `--build` 会先同步 H2 迁移、构建后端 jar 与前端产物；已有产物时省略（会改跑 `--check` 校验迁移同步）。
- `--jdk=` 指向 **JDK 17**（`jlink`/`jar` 来自这里），默认 `D:/code_tools/JDK17`。
- `--out=` 输出目录，默认 `C:/Users/HX/guiyuan-portable`。

产物：`<out>/归源-便携版/` 与 `<out>/归源-便携版.zip`（实测 252MB / 233MB）。

## 包内结构

```text
归源-便携版/
├── 启动归源.bat        # 启动归源 → 打开浏览器（首次打印管理员密码）
├── 停止归源.bat        # 关闭归源
├── 使用说明.html       # 给非技术用户看的三步上手指南（首次启动自动打开）
├── 版本信息.txt
├── data/               # 用户数据：H2 数据库、上传照片、日志、随机生成的密码与密钥
└── app/
    ├── app.jar         # 后端 + 打包进去的前端产物 + H2 迁移 + portable 档配置
    └── runtime/        # jlink 精简 Java 运行时（44MB）
```

## 为什么用嵌入式 H2 而不是内置 MySQL

先做的版本内置了便携 MySQL，实测在**中文路径**下直接失败：

```text
mysqld 启动参数 ...\归源-便携版\data\mysql
[ERROR] Failed to set datadir to 'C:\Users\HX\data\' (OS errno: 2)
```

mysqld 会把非 ASCII 路径截断，而绝大多数用户会解压到「桌面」。此外还多了 89MB、一个额外端口和一个需要善后的后台进程。
改用 H2 文件库后：包体 339MB → **252MB**、无额外进程、中文路径与空格路径都可用。

H2 迁移由 [build-h2-migrations.mjs](build-h2-migrations.mjs) 从 MySQL 迁移机械生成（`db/migration-h2`），打包前会 `--check` 校验同步：

| 改写点 | 原写法 | H2 写法 |
| --- | --- | --- |
| 数据修复 | `UPDATE users u LEFT JOIN (...) SET ...` | 两条 `UPDATE ... WHERE ...` |
| 加列 | 一条 `ALTER TABLE` 多个 `ADD COLUMN` | 拆成多条 |
| 放宽 NULL | `MODIFY COLUMN data LONGBLOB NULL` | `ALTER COLUMN data SET NULL` |
| 布尔列 | `TINYINT(1) DEFAULT 0` | `BOOLEAN DEFAULT 0` |
| 生成列 + 唯一索引 | `ADD COLUMN ... STORED, ADD UNIQUE INDEX ...` | 生成列 + 独立 `CREATE UNIQUE INDEX` |

## 设计要点

- **单进程提供页面**：前端产物打进 jar 的 `classpath:/static/`，`WebConfig` 提供 SPA 回退（`/publication/12` 可直接打开），
  `SecurityConfig` 放行静态与浏览器导航，`/api/**` 仍然要求鉴权；缺失静态资源返回 404（不再被兜底成 500）。
- **首次启动随机凭据**：`data/config.cmd` 存随机管理员密码与随机 `JWT_SECRET`，
  以 `portable,production` 档启动，让 `SecurityStartupCheck` 用该密码替换出厂 `123456`。
- **只监听本机**：`SERVER_ADDRESS=127.0.0.1`、端口 `8088`；局域网访问留给后续版本。
- **数据即备份**：全部数据在 `data/`（H2 文件库），拷贝该文件夹就是完整备份。

## 实测（本机，中文路径，Windows 11）

| 指标 | 结果 |
| --- | --- |
| 首次启动到 `/api/health` 200 | 27 秒（含 21 个 H2 迁移） |
| 再次启动 | 25 秒 |
| `GET /` / 深链接 `/publication/1` | 200 / 200（同一份 SPA） |
| 未带 token 访问 `/api/publications` | 401 |
| 用窗口里打印的随机密码登录 | 200 + token |
| 停止后数据 | 保留（重启后同一密码仍可登录） |

## 已知限制

- 包体 233MB（主要来自出版用中文全字库）。
- 未签名 → Windows SmartScreen 会提示一次，说明里已写明处理方式。
- 首次启动 20–30 秒（激活 JVM 与建库），暂无启动画面。
- 暂不支持局域网访问与自动更新。
