# 维护手册（接手前先读这一页）

> 这个仓库的目标状态是：**别人不需要我在场也能把它跑起来、改起来、发出新版本**。
> 如果你只有 10 分钟，读「30 分钟内能做的最有价值的三件事」；如果你要改代码，读「架构地图」和「不要动的红线」。

## 1. 三条命令

```bash
# 本地起（Docker：数据库 + 后端 + 前端）
cp release/.env.dev.example release/.env.dev
docker compose --env-file release/.env.dev -f release/docker-compose.dev.yml up --build -d

# 改代码时（分别启动）
cd backend && ./mvnw spring-boot:run        # :8080
cd frontend && npm ci && npm run dev       # :5173，/api 代理到 :8080

# 出门前必跑的检查（与 CI 等价）
cd frontend && npm run test && npm run test:perf && npm run build && npm run lint && npm run biome:check
cd backend && ./mvnw test

# MySQL 8 真库档（默认档跑 H2 并跳过 @Tag("mysql")；改迁移 / 实体 / 唯一约束后必跑）
# 需要 DB_URL=jdbc:mysql://...（DB_USERNAME / DB_PASSWORD 按需），CI 的 backend job 用自带 MySQL service 跑
cd backend && ./mvnw test -Pmysql-it
```

## 2. 发版流程（Docker 镜像）

```bash
# 1) 版本号与 frontend/package.json 的 version 保持一致
# 2) 合并到 main 后，CI 全绿会自动触发 cd.yml，构建并推送带提交 SHA 与 latest 标签的前后端镜像到 GHCR
# 3) 需要自动部署时，在 Actions 手动触发 CI workflow 并勾选 deploy=true（或配置仓库变量 DEPLOY_ENABLED=true）
# 4) 手动部署、更新与回滚命令见 release/README.md
```

Web 端不提供 Windows 便携包或移动端 App。另有独立的 Windows 单机离线桌面版（Tauri + 本地 SQLite），由 `.github/workflows/desktop-build.yml` 构建安装包；发版前按 [桌面版说明](desktop/README.md) 的发版检查清单验证，桌面版的数据库迁移与备份约定见同文。

## 3. 架构地图

| 位置 | 职责 | 关键约定 |
| --- | --- | --- |
| `frontend/src/features/` | 12 个功能模块（导出、历史、冲突、校验、协作、出版……） | 按功能放代码，别在 `views/` 里堆逻辑 |
| `frontend/src/lib/` | 世系布局、亲属称谓、同步状态文案 | 布局改动必须带 `*.test.ts` |
| `frontend/src/components/` | 工作台与基础组件（`BaseButton`/`BaseTag`/`BaseDialog`） | 新按钮走 BaseButton，别自造 `.btn` |
| `frontend/src/features/book-editor/` | 统一谱书模型与 Markdown / Typst / 现代预览 / 古籍竖排 / Word 导出 | 新格式先扩展 `bookModel.ts`，别各写一套数据提取 |
| `frontend/share-viewer/` | 独立打包的离线加密查看器 | 与主应用分开构建 |
| `backend/.../controller/` | HTTP 层与鉴权边界 | 一律通过 `CurrentUserResolver` 取用户 |
| `backend/.../db/migration/` | **MySQL 迁移（唯一事实来源）** | 只增不改 |
| `release/` | Compose、Dockerfile、Nginx 与运维说明 | 部署入口统一为 Docker Compose |
| `docs/architecture.md` | 领域词汇、数据模型、分支归宗、认领审阅与出版导出说明 | 领域/接口变更时同步更新 |

### 数据库

服务端统一使用 MySQL 8（Docker Compose 管理）；后端单元测试使用 H2 内存库（`ddl-auto=create-drop`），不再维护 H2 迁移目录和便携版运行档。

## 4. 不要动的红线

- **`JWT_SECRET` 按原始 UTF-8 字节读取，不要改成 Base64 解码**：老部署用过 hex 与明文密钥，解码会静默换掉签名密钥。
- **`frontend/biome.json` 里 `.vue` 的 JS linter 处于关闭状态**：Biome 不解析 Vue 模板，会误报未使用；先别打开。
- **设计令牌**：颜色、间距、圆角、时延、z-index 只能用 `styles/tokens/` 里的令牌；`check-design-system.mjs` 会拦硬编码色值、越过 4px 尺度的间距、新旧混用的半文言文案（含 E2E 用例）。
- **`*_test` 的假数据别引用真实亲属信息**，样例全部是生成的。

## 5. 质量门（都已自动化，别绕过）

CI 四关：ESLint / Frontend Tests / Backend Tests / E2E Tests，全绿才允许打镜像与发版。

自研校验（都在 `npm run lint` 里，失败会给出精确文件与行号）：

| 脚本 | 拦住什么 |
| --- | --- |
| `frontend/scripts/check-design-system.mjs` | 未定义令牌、令牌 fallback、硬编码 hex、裸 `<select>`、复古混杂文案、E2E 文案漂移 |
| `frontend/scripts/check-repo-hygiene.mjs` | UTF-8 BOM、CRLF |
| `frontend/scripts/check-readme.mjs` | README 图片/锚点/命令失效、端到端用例数字漂移、Star History 指向错误仓库 |
| `backend` 内的 `*GuardTest` | 控制器契约（`@Positive`、禁裸 Map）、鉴权边界、JWT 密钥处理 |

补充约定：

- 前端变异测试当前 mutate `frontend/src/features/canvas/cardTextureCache.ts`，Stryker 门槛 `break: 31`（见 `frontend/stryker.config.mjs`）；保持门槛不降，按季度评审并逐步提高。
- E2E 分成三组：主套件 `npm run test:e2e`（含分支归宗、认领审阅、冒烟）、照片套件 `npm run test:e2e:photos`、备份还原真实 MySQL 演练 `npm run test:e2e:backup`（CI 在 e2e job 中安装 `mysql-client` 后执行）。

## 6. 已知限制（写进 README，也是你回来看时的清单）

- 复杂跨代/交叉血缘在部分传统布局下仍需人工核对；GEDCOM 导入是**追加**语义，重复导入会产生重复人物。
- 协作冲突：同一人物支持字段级对比解决；家庭结构或整谱版本冲突需人工处理后再保存。
- Web 工作台不含移动端专门适配或 Windows 便携包；Windows 单机离线桌面版单独维护，只支持单人离线使用，不含协作、支谱、GEDCOM 等在线能力。

## 7. 出问题先看哪里

| 现象 | 先看 |
| --- | --- |
| Docker 部署异常 | `docker compose ... logs backend`；`.env` 的 `JWT_SECRET` 是否 ≥32 字节 |
| CI 红在 lint | 报错会直接给文件名与行号，按提示改，别加 ignore |
| CI 红在 E2E | 先本地跑 `npm run test:e2e`；文案类断言已由 `check-readme.mjs` 与设计守卫前置拦截 |
| 数据/照片丢失 | Compose 卷是否整体备份过 |

## 8. 30 分钟内能做的最有价值的三件事

1. **跑一遍 `npm test` 与 `./mvnw test`**，确认基线是绿的（这是你判断"哪里被我改坏了"的唯一参照）。
2. **发一个新版本**（第 2 节），哪怕只改文档：让“能发版”这条链路保持活着。
3. **给 Issues 里最老的一条回一句话**：项目存活的信号不是代码量，是有人回话。

## 9. 如果你打算长期不再碰它

- 保持 tag 与镜像标签可追溯（源码 + 带提交 SHA 的 GHCR 镜像），这样别人能复现你的构建。
- 在仓库 About 里写清「维护状态：低维护 / 仅修安全问题」，比让人猜要好。
- 若决定不再维护，README 顶部加一行 archived 说明，并把已知限制置顶——这是对使用者最负责的做法。
