<div align="center">

<img src="frontend/public/favicon.svg" alt="归源图标" width="64" height="64" />

# 归源

**把散在 Excel、微信群和 Word 里的家族资料，收进一份可协作、能出版的谱。**

自部署的 Web 族谱工作台：录入人物与复杂亲属关系 → 在世系图上直接改 → 族人协作修订 → 导出谱牒正文、无损矢量 PDF、古籍竖排书页或加密离线网页。

[![CI](https://github.com/qinyan104/guiyuan/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/qinyan104/guiyuan/actions/workflows/ci.yml)
[![Demo](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-GitHub%20Pages-0969da?style=flat-square)](https://qinyan104.github.io/guiyuan/)
[![Stars](https://img.shields.io/github/stars/qinyan104/guiyuan?style=flat-square)](https://github.com/qinyan104/guiyuan/stargazers)
[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg?style=flat-square)](LICENSE)
[![Vue](https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square&logo=vuedotjs&logoColor=white)](https://vuejs.org/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.3-6DB33F?style=flat-square&logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![Java](https://img.shields.io/badge/Java-17-orange?style=flat-square&logo=openjdk&logoColor=white)](https://openjdk.org/)
[![MySQL](https://img.shields.io/badge/MySQL-8-4479A1?style=flat-square&logo=mysql&logoColor=white)](https://www.mysql.com/)

</div>

<p align="center">
  <img src="screenshots/1.唐朝帝王世系图-卡片模式.png" alt="唐朝帝王世系图在归源工作台中的卡片模式视图" width="1000" />
</p>

> 🏠 **数据留在你自己的机器上**：归源不托管你的族谱。一条命令把数据库、后端和前端起在自己的服务器，族谱与照片存在你指定的卷里，要备份就整卷备份，还原前自动校验备份完整性。

## 界面一览

以下截图均截取自真实运行的归源工作台（示例数据：《唐朝帝王世系图》，66 人 · 14 世 · 跨度 342 年）。

### 世系画布与人物编辑

<table>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/2.唐朝帝王世系图-纯文字竖排模式.png" alt="纯文字竖排模式" width="100%" />
      <br /><sub><b>纯文字竖排模式</b>：紧凑呈现大宗世系与吊线关系</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/人物信息编辑对话框.png" alt="人物信息编辑对话框" width="100%" />
      <br /><sub><b>人物编辑对话框</b>：生卒、配偶、父母、子女拖拽排序与批量速录</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/7.1版式设置-卡片模式.png" alt="版式设置-卡片模式" width="100%" />
      <br /><sub><b>版式设置（卡片模式）</b>：尺寸间距、圆角阴影、字号与显示项实时调整</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/7.2版式设置-纯文字竖排模式.png" alt="版式设置-纯文字竖排模式" width="100%" />
      <br /><sub><b>版式设置（竖排模式）</b>：姓名/吊线配色、字号与世系标记自定义</sub>
    </td>
  </tr>
</table>

### 大事年表与世系统计

<table>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/3.1大事年表-生平跨度.png" alt="大事年表-生平跨度" width="100%" />
      <br /><sub><b>大事年表（生平跨度）</b>：横向对照各代人物生卒时间与在世重叠</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/3.2大事年表-时间轴.png" alt="大事年表-时间轴" width="100%" />
      <br /><sub><b>大事年表（时间轴）</b>：按年代快速跳转，标注干支年与定位入口</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="screenshots/4.世系统计.png" alt="世系统计面板：世代分布、编修完整度、寿数分布、常用字辈与姓氏分布" width="960" />
  <br /><sub><b>世系统计</b>：一键查看世代男女分布、编修完整度、寿数分布、常用字辈与姓氏构成</sub>
</p>

### 出版导出与协作动态

<table>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/5.1出版导出-古籍竖排.png" alt="出版导出-古籍竖排" width="100%" />
      <br /><sub><b>古籍竖排预览</b>：朱丝栏/乌丝栏、仿宋/宋体/楷体、鱼尾与双行夹注</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/5.2出版导出-文稿预览.png" alt="出版导出-文稿预览" width="100%" />
      <br /><sub><b>文稿预览</b>：实时渲染谱序、凡例、世系正文与外嫁标注，一键复制/下载 Markdown</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="screenshots/6.动态协作.png" alt="协作动态面板：按操作类型与关键词追踪全部变更" width="960" />
  <br /><sub><b>协作动态</b>：按人物变更、族谱信息、分享协作与危险操作筛选追踪修订记录</sub>
</p>

## 它能做什么

一件家谱工作的日常，在归源里就是五个动作：**建谱 → 录关系 → 看脉络 → 一起改 → 出版**。

- **整理人物资料**：姓名、生卒（公历/农历、年份精度）、字号、宗支、备注、头像与家族相册；支持再婚、过继（嗣）、收养（养）、兼祧等多父母关系，可指定主父母家庭决定正文归属，支持子女排序与批量速录。
- **梳理世系画布**：卡片模式与纯文字竖排模式自由切换，现代 / 苏式 / 欧式多种布局预设，拖拽缩放、定位与微缩地图；支持支系拆分、挂载、归宗写回与物理合并。
- **洞察家族脉络**：自动生成**大事年表**（时间轴 + 生平跨度图，支持按年代跳转）与**世系统计**（世代分布、编修完整度、寿数分布、常用字辈、姓氏分布）；规则校验自动发现年龄跨度、出生顺序、世代关系、疑似重复人物与孤立分支。
- **多人共同修订**：协作者与访客权限（浏览者统一只读）、人物认领邀请、变更审核与协作动态；单人保存使用行级乐观锁与防过期快照覆盖保护，分支归宗与同一人物冲突均支持字段级与家庭关系级对比检测。
- **交付多元成果**：现代谱书 Typst、古籍竖排 HTML、Markdown 谱稿、Word 文档、无损矢量 PDF、PNG/SVG、加密离线交互网页及 GEDCOM 数据交换。

## 出版导出

同一份数据，多种交付形态。都由工作台里的同一份谱书模型（谱序、凡例、世系表、人物小传、人名索引）生成，不会各改一版：

| 格式 | 适合的用途 |
| --- | --- |
| JSON | 保存族谱数据与版式设置（含人物头像与相册照片），供归源再次导入或跨实例迁移 |
| Markdown | 按世代、人物、配偶与子女关系生成谱牒正文草稿，继续在 Typora/Obsidian 中校订 |
| Word 文档 (.doc) | 含凡例、世系表、人物小传与人名索引，可直接用 Word / WPS 打开排版或打印 |
| 现代谱书 HTML | 现代中式典雅横排谱书，支持多配色、纸色、字号密度、自定义印章与离线只读 HTML 下载，可直接打印或「存为 PDF」 |
| 古籍竖排 HTML | 零脚本竖排古籍书页，支持**对折线装（横版）**与**单页竖版**两种装订模式，含朱丝栏/乌丝栏/蓝印本、暖宣/竹黄纸色、双花鱼尾、双行夹注与对折中缝线，可离线打开并打印或「存为 PDF」 |
| PDF | 前端无损矢量直出世系图，支持打印或高清分享 |
| PNG / SVG | 世系图用于交流、文档插图或后续排版 |
| 自包含 HTML | 离线交互查看器，支持 AES-GCM 密码加密、隐私脱敏收紧、主题切换、搜索与人物详情 |
| GEDCOM | 与其他族谱工具交换数据，尽可能保真保留源字段；导入合并的限制见下文 |

领域模型、分支归宗与出版链路说明见 [docs/architecture.md](docs/architecture.md)。

## 能力边界（先看这一段）

可信的工具要先把不擅长的事说清楚：

- **复杂血缘**：再婚、过继、收养、兼祧已支持；极复杂的跨代或交叉血缘，在部分传统布局下仍建议结合校验提示人工核对。
- **GEDCOM**：导入内容会作为新人物与新家庭**追加**并避让现有编号，重复导入会产生重复人物；扩展字段建议先在测试副本上验证。
- **校验与冲突**：规则检查只负责发现疑点，结论仍需对照原始资料；涉及家庭结构、分支合并或整谱版本的冲突需处理后再保存。
- **古籍装帧**：字体、印刷与装帧仍交给后续专业工具，归源负责把内容与版式准备到位。
- **终端形态**：当前正式主推面向桌面浏览器的**自部署 Web 工作台**，不提供移动端 App / 手机专门适配。
- **数据保管**：Web 版的照片存放于外部上传目录（兼容旧库 BLOB 双读并提供管理员迁移接口），备份必须同时覆盖数据库与上传卷（还原前会校验备份完整性），见 [照片存储说明](backend/PHOTO_STORAGE.md) 与 [部署说明](release/README.md)。

## 近期重点更新

- **出版工作台全面升级**：出版配置独立持久化至数据库（文风、版式、章节与精修互不覆盖画布修订）；新增文风预设（含实时例句预览与高级微调折叠）、章节自由编排、单人传文与卷首精修（支持留空隐藏）、草稿视图内置红黑校对本；古籍竖排新增「蓝印本」「暖宣/竹黄纸色」「自定义印章」「对折中缝线」与「单页竖版」双装订模式；现代谱书补齐多配色、纸色、字号密度与离线只读 HTML 下载。
- **数据安全与防覆盖**：防止过期快照或延迟编辑覆盖最新族谱数据；收紧离线查看器隐私脱敏规则。
- **分支归宗与冲突检测**：新增家庭关系级合并冲突检测，并优化大规模人物关系对比性能。
- **GEDCOM 保真度提升**：修复导出/导入过程中部分字段丢失问题。
- **备份还原校验**：`release/` 备份与还原脚本增加前置完整性校验，降低误还原风险。
- **核心算法共享层**：抽取零依赖的 `@guiyuan/core`（`packages/core/`），统一承载世系布局、亲属称谓、农历历法与草稿校验。

## 三条命令跑起来

无需在本机安装 Java、Node.js 和 MySQL，Compose 会一起拉起数据库、后端与前端（首次构建需要联网）：

```bash
cp release/.env.dev.example release/.env.dev
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml up --build -d
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml ps
```

打开 [http://localhost:5173](http://localhost:5173)，用开发管理员 `root` / `123456` 登录。Windows PowerShell 把第一行换成 `Copy-Item release/.env.dev.example release/.env.dev`。

随后在族谱列表里新建族谱或导入 GEDCOM/JSON 数据，即可体验完整世系图编辑、大事年表、世系统计与出版导出。

停止服务（保留数据卷，加 `-v` 会连同数据库与上传文件一起删除）：

```bash
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml down
```

> [!IMPORTANT]
> 本地体验配置使用开发凭据与 HTTP，只用于本机测试。对外部署请走下面的生产配置，启用 HTTPS 与安全 Cookie。

## 生产部署

### 用预构建镜像（不本地编译，适合 NAS / 小主机）

主分支每次通过 CI 后，CD 会把镜像推送到 GitHub Container Registry，公开可匿名拉取，无需登录：

| 服务 | 镜像 |
| --- | --- |
| 后端 | `ghcr.io/qinyan104/guiyuan-backend:latest` |
| 前端 | `ghcr.io/qinyan104/guiyuan-frontend:latest` |

先从模板生成 `release/.env`：

```bash
cp release/.env.example release/.env
```

再把两个镜像地址填进去：

```text
BACKEND_IMAGE=ghcr.io/qinyan104/guiyuan-backend:latest
FRONTEND_IMAGE=ghcr.io/qinyan104/guiyuan-frontend:latest
```

```bash
docker compose --env-file release/.env -f release/docker-compose.deploy.yml pull
docker compose --env-file release/.env -f release/docker-compose.deploy.yml up -d
```

镜像只提供 `latest` 与提交 SHA 两种标签，两者指向同一 digest。想固定版本就把 `latest` 换成具体提交的完整 SHA（见仓库提交记录），`release/.env.example` 的注释也要求生产环境不要使用浮动标签。数据库密码、`JWT_SECRET`、`APP_CORS_ALLOWED_ORIGINS` 与 `INITIAL_ADMIN_PASSWORD` 等其余变量、HTTPS 反向代理要求与下面的源码部署一致。

### 从源码构建

```bash
cp release/.env.example release/.env
docker compose --env-file release/.env -f release/docker-compose.yml up --build -d
docker compose --env-file release/.env -f release/docker-compose.yml ps
```

`release/.env` 需填写数据库密码、`JWT_SECRET`、实际域名对应的 `APP_CORS_ALLOWED_ORIGINS` 与首次管理员密码 `INITIAL_ADMIN_PASSWORD`。首次管理员为 `root`，密码须为 8–100 位、含大小写字母与数字。生产配置启用安全 Cookie，必须经 HTTPS 反向代理访问。镜像构建、更新、回滚与带校验的备份/还原步骤见 [release/README.md](release/README.md)。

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
- **共享核心**：`@guiyuan/core`（`packages/core/`），零依赖 TypeScript 包，统一实现世系布局、亲属称谓、农历历法与草稿校验。
- **后端**：Java 17、Spring Boot 3.3、Spring Security、Spring Data JPA、Flyway；JWT 鉴权、行级乐观锁与变更审核。
- **存储与部署**：MySQL 8、Docker Compose、Nginx；照片与备份走独立上传卷；单元测试默认使用 H2。

```text
guiyuan/
├── frontend/
│   ├── src/features/       # 功能模块：导出、历史、冲突、校验、协作、出版、统计、年表……
│   ├── src/lib/            # 重导出 @guiyuan/core 的世系布局与亲属称谓
│   ├── share-viewer/       # 独立打包的离线加密查看器
│   ├── src/components/     # 工作台与基础组件
│   └── e2e/                # Playwright 端到端用例
├── backend/
│   ├── src/main/java/      # API、强类型 DTO、业务逻辑
│   ├── src/main/resources/db/migration/   # Flyway 迁移
│   └── src/test/
├── packages/
│   └── core/               # @guiyuan/core：零依赖纯算法与校验层
├── release/                # Compose、镜像、备份校验脚本与运维说明
└── screenshots/            # README 功能展示截图
```

<details>
<summary><b>关于实验性桌面离线版（暂未正式发布）</b></summary>

仓库内保留了 `desktop/` 目录（基于 Tauri 2 + 本地 SQLite 的 Windows 单机离线原型），并复用了 `packages/core/`。目前仍处于内部打磨阶段、**暂不正式推出安装包**，现阶段建议直接使用自部署 Web 工作台。如果你是开发者想了解其实现细节，可查阅 [desktop/README.md](desktop/README.md)。

</details>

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

README 里的图片、链接与命令同样受校验：`npm run lint` 中的 [check-readme.mjs](frontend/scripts/check-readme.mjs) 会检查图片是否存在、单图体积（≤ 600KB）、锚点是否可跳转、示例命令引用的脚本与 Compose 文件是否真实存在、端到端用例数字是否与仓库一致。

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
