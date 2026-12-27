<div align="center">

# 归源

**把散在 Excel、微信群和 Word 里的家族资料，收进一份可协作、能出版的谱。**

自部署的 Web 族谱工作台：录入人物与复杂亲属关系 → 在世系图上直接改 → 族人协作修订 → 导出谱牒正文、无损矢量 PDF、古籍竖排书页或加密离线网页。

[![CI](https://github.com/qinyan104/guiyuan/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/qinyan104/guiyuan/actions/workflows/ci.yml)
[![Stars](https://img.shields.io/github/stars/qinyan104/guiyuan?style=flat-square)](https://github.com/qinyan104/guiyuan/stargazers)
[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg?style=flat-square)](LICENSE)
[![Vue](https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square&logo=vuedotjs&logoColor=white)](https://vuejs.org/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.3-6DB33F?style=flat-square&logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![Java](https://img.shields.io/badge/Java-17-orange?style=flat-square&logo=openjdk&logoColor=white)](https://openjdk.org/)
[![MySQL](https://img.shields.io/badge/MySQL-8-4479A1?style=flat-square&logo=mysql&logoColor=white)](https://www.mysql.com/)

</div>

<p align="center">
  <img src="screenshots/hero-100.png" alt="百人宗族在归源工作台中的完整世系图：四世同堂，按房分支排布" width="1000" />
</p>

> 🏠 **数据留在你自己的机器上**：归源不托管你的族谱。一条命令把数据库、后端和前端起在自己的服务器，族谱与照片存在你指定的卷里，要备份就整卷备份。

## 它能做什么

一件家谱工作的日常，在归源里就是四个动作：**建谱 → 录关系 → 一起改 → 出版**。

- **整理人物资料**：姓名、生卒（公历/农历、年份精度）、字号、宗支、备注、照片；再婚、过继（嗣）、收养（养）、兼祧等多父母关系，可指定主父母家庭决定正文归属。
- **梳理世系**：现代 / 苏式 / 欧式三种布局，拖拽缩放、微缩地图与全局指令面板定位；支持支系拆分、挂载、归宗写回与物理合并。
- **发现录入问题**：自动检查年龄跨度、出生顺序、世代关系、疑似重复人物与孤立分支。
- **多人共同修订**：协作者与访客权限（浏览者统一只读）、认领邀请、变更审核、修改记录；单人保存用行级乐观锁，同一人物冲突支持字段级对比一键解决。
- **交付成果**：Markdown 谱稿、Word 文档、Typst 现代谱书、古籍竖排 HTML、无损矢量 PDF、PNG/SVG、加密离线网页、GEDCOM 交换。

## 出版导出

同一份数据，多种交付形态。都由工作台里的同一份谱书模型（谱序、凡例、世系表、人物小传、人名索引）生成，不会各改一版：

| 格式 | 适合的用途 |
| --- | --- |
| JSON | 保存族谱数据与版式设置（含人物头像与相册照片），供归源再次导入或迁移到桌面版 |
| Markdown | 按世代、人物、配偶与子女关系生成谱牒正文草稿，继续校订和排版 |
| Word 文档 (.doc) | 含凡例、世系表、人物小传与人名索引，可直接用 Word / WPS 打开排版或打印 |
| Typst 源码 | 现代中式典雅横排谱书源码，离线 `typst compile` 直接出 PDF |
| 古籍竖排 HTML | 零脚本竖排线装书页，可预览、打印或「存为 PDF」 |
| PDF | 前端无损矢量直出世系图，支持打印或高清分享 |
| PNG / SVG | 世系图用于交流、文档插图或后续排版 |
| 自包含 HTML | 离线交互查看器，支持 AES-GCM 密码加密、主题切换、搜索与人物详情 |
| GEDCOM | 与其他族谱工具交换数据；导入合并的限制见下文 |

Markdown 与 Word 文档可交给 Word/WPS 继续排版；Typst 可切换 A4/B5、朱红或墨黑与人名索引，也可直接用浏览器打印为 PDF；古籍竖排可切换朱丝栏 / 乌丝栏、纸张与鱼尾装饰；加密 HTML 给族人一个能自己打开、不能外传的只读版本。领域模型、分支归宗与出版链路说明见 [docs/architecture.md](docs/architecture.md)。

## 能力边界（先看这一段）

可信的工具要先把不擅长的事说清楚：

- **复杂血缘**：再婚、过继、收养、兼祧已支持；极复杂的跨代或交叉血缘，在部分传统布局下仍建议结合校验提示人工核对。
- **GEDCOM**：导入内容会作为新人物与新家庭**追加**并避让现有编号，重复导入会产生重复人物；扩展字段建议先在测试副本上验证。
- **校验与冲突**：规则检查只负责发现疑点，结论仍需对照原始资料；涉及家庭结构或整谱版本的冲突需处理后再保存。
- **古籍装帧**：字体、印刷与装帧仍交给后续专业工具，归源负责把内容与版式准备到位。
- **终端形态**：归源提供两类终端——面向桌面浏览器的自部署 Web 工作台（多人协作、支系归宗、GEDCOM 等在线能力），以及 Windows 单机离线桌面版（Tauri + 本地 SQLite，同一台电脑单人使用，不含协作 / 支谱 / GEDCOM 等在线能力）。两者数据不自动互通，换端请用 JSON 草稿或完整备份迁移。不提供移动端 App / 手机专门适配。
- **数据保管**：Web 版的照片存放于外部上传目录（兼容旧库 BLOB 双读并提供管理员迁移接口），备份必须同时覆盖数据库与上传卷，见 [照片存储说明](backend/PHOTO_STORAGE.md) 与 [部署说明](release/README.md)。桌面版的“完整备份（.gybackup）”同时打包数据库与全部照片，可在另一台电脑完整还原；旧版“数据库 SQL”不含照片文件。详见 [桌面版说明](desktop/README.md)。

## 三条命令跑起来

无需在本机安装 Java、Node.js 和 MySQL，Compose 会一起拉起数据库、后端与前端（首次构建需要联网）：

```bash
cp release/.env.dev.example release/.env.dev
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml up --build -d
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml ps
```

打开 [http://localhost:5173](http://localhost:5173)，用开发管理员 `root` / `123456` 登录。Windows PowerShell 把第一行换成 `Copy-Item release/.env.dev.example release/.env.dev`。

随后在族谱列表里导入示例数据，一分钟内就能看到上面那张完整的世系图：[100 人示例](samples/performance-test-100-persons.json)、[500 人示例](samples/performance-test-500-persons.json)，千人至万人规模见 [samples/](samples/)。

停止服务（保留数据卷，加 `-v` 会连同数据库与上传文件一起删除）：

```bash
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml down
```

> [!IMPORTANT]
> 本地体验配置使用开发凭据与 HTTP，只用于本机测试。对外部署请走下面的生产配置，启用 HTTPS 与安全 Cookie。

## 生产部署

```bash
cp release/.env.example release/.env
docker compose --env-file release/.env -f release/docker-compose.yml up --build -d
docker compose --env-file release/.env -f release/docker-compose.yml ps
```

`release/.env` 需填写数据库密码、`JWT_SECRET`、实际域名对应的 `APP_CORS_ALLOWED_ORIGINS` 与首次管理员密码 `INITIAL_ADMIN_PASSWORD`。首次管理员为 `root`，密码须为 8–100 位、含大小写字母与数字。生产配置启用安全 Cookie，必须经 HTTPS 反向代理访问。镜像构建、更新、回滚与备份的步骤见 [release/README.md](release/README.md)。

## Windows 桌面离线版

不部署服务器也能在单台 Windows 电脑上整理家谱：桌面版使用 Tauri 2 打包同一套 Web 工作台，数据保存在本机 SQLite 与照片目录中，离线可用。当前定位是**单机离线（单人使用）**：不含多人协作、支谱挂载、GEDCOM 与分享等在线能力。

- 在“设置 → 本地备份与还原”下载**完整备份（.gybackup）**，它同时包含数据库与全部照片，可在另一台电脑完整还原；旧版“数据库 SQL”文件不含照片文件。
- 从 Web 版迁移：在 Web 工作台导出 JSON 草稿（含人物头像与相册照片），再到桌面版族谱中导入；导入会替换当前族谱的人物与版式设置，并把相册照片追加到当前族谱相册。
- 数据目录、构建方式、支持范围与发版检查清单见 [桌面版说明](desktop/README.md)。

## 源码开发

| 工具 | 版本要求 |
| --- | --- |
| Java | 17 |
| Node.js | 20.19+（20.x）、22.13+（22.x）或 24.x，与锁文件中的工具依赖一致 |
| MySQL | 8.0 |
| Maven | 使用仓库自带的 Maven Wrapper，无需单独安装 |

```sql
CREATE DATABASE genealogy CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

复制 [backend/.env.example](backend/.env.example) 为 `backend/.env.local`，填写 `DB_URL`、`DB_USERNAME`、`DB_PASSWORD` 与 `JWT_SECRET`（按原始 UTF-8 文本读取，至少 32 字节，不要提交本地配置），然后分别启动：

```bash
cd backend && ./mvnw spring-boot:run     # Windows: ./mvnw.cmd spring-boot:run
cd frontend && npm ci && npm run dev     # Vite 把 /api 代理到 :8080
```

后端默认监听 `http://localhost:8080`，健康检查 `/api/health`；Flyway 会在启动时自动执行迁移。使用默认端口时请先停掉上面的 Compose 环境。

## 架构与技术栈

- **前端**：Vue 3、TypeScript、Vite、Pinia、Vue Router、Vitest、Playwright；世系图渲染、增量编辑与撤销/重做都在浏览器里完成。
- **后端**：Java 17、Spring Boot 3.3、Spring Security、Spring Data JPA、Flyway；JWT 鉴权、行级乐观锁与变更审核。
- **存储与部署**：MySQL 8、Docker Compose、Nginx；照片与备份走独立上传卷；部分测试使用 H2。

```text
guiyuan/
├── frontend/
│   ├── src/features/       # 12 个功能模块：导出、历史、冲突、校验、协作、出版……
│   ├── src/lib/            # 世系布局与亲属称谓计算
│   ├── share-viewer/       # 独立打包的离线加密查看器
│   ├── src/components/     # 工作台与基础组件
│   └── e2e/                # Playwright 端到端用例
├── backend/
│   ├── src/main/java/      # API、强类型 DTO、业务逻辑
│   ├── src/main/resources/db/migration/   # Flyway 迁移
│   └── src/test/
├── release/                # Compose、镜像与运维说明
├── samples/                # 100–10000 人示例数据
├── screenshots/            # README 主图（脚本生成）
└── scripts/                # 截图生成等工具脚本
```

## 质量把关

CI 在每次推送与 PR 上跑完整四关，徽章就是当前 `main` 的真实状态：

| 关卡 | 内容 |
| --- | --- |
| ESLint | ESLint + 设计系统校验（令牌、硬编码色值、割裂文案、E2E 文案漂移）+ 仓库卫生（UTF-8 无 BOM、LF） |
| Frontend Tests | Vitest 全量用例与覆盖率、`vue-tsc` 类型检查 + 生产构建 |
| Backend Tests | JUnit、控制器契约与鉴权边界守卫、JWT 密钥处理 |
| E2E Tests | Playwright 端到端 34 个用例：登录、族谱 CRUD、工作台人物编辑、GEDCOM 导入合并、协作者与分享、管理后台、分支归宗与冲突覆盖、认领审阅闭环、关键页面冒烟、Canvas 预览回退与导出；另有备份还原真实 MySQL 演练 `npm run test:e2e:backup` |

```bash
cd frontend && npm run test && npm run build && npm run lint && npm run biome:check
cd backend && ./mvnw test
cd backend && ./mvnw test -Pmysql-it   # MySQL 8 真库集成测试档（需要 DB_URL 指向可用的 MySQL）
cd frontend && npx playwright install chromium && npm run test:e2e   # 需先启动前后端
```

README 里的图片、链接与命令同样受校验：`npm run lint` 中的 [check-readme.mjs](frontend/scripts/check-readme.mjs) 会检查图片是否存在、锚点是否可跳转、示例命令引用的脚本与 Compose 文件是否真实存在、端到端用例数字是否与仓库一致。首页主图由 [capture-readme-shots.mjs](frontend/scripts/capture-readme-shots.mjs) 从真实运行的应用生成，不靠手工截屏。

## Star History

<p align="center">
  <a href="https://star-history.com/#qinyan104/guiyuan&Date">
    <img src="https://api.star-history.com/svg?repos=qinyan104/guiyuan&type=Date" alt="Star History Chart" width="800" />
  </a>
</p>

如果归源帮你省下了一整季手工排谱的时间，一颗 ⭐ 会让更多人找到它。

## 反馈与贡献

欢迎通过 Issues 反馈问题或提出建议。复现问题时请附操作步骤、预期结果、实际结果和运行环境；涉及族谱数据时使用脱敏的最小样例，不要上传真实亲属资料或本地密钥。

改代码前请先看 [MAINTAINING.md](MAINTAINING.md)（架构地图、发版流程、质量门与红线）和 [docs/architecture.md](docs/architecture.md)（领域词汇、数据模型、分支归宗、认领审阅与出版导出）。

提交代码变更时，请说明解决的问题、验证方式，以及是否涉及数据格式或数据库迁移。

## 开源协议

本项目采用 GNU Affero General Public License v3（AGPL v3），详见 [LICENSE](LICENSE)。
