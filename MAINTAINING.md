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
cd frontend && npm run test && npm run build && npm run lint && npm run biome:check
cd backend && ./mvnw test
```

## 2. 发版流程（Windows 便携版）

```bash
# 1) 同步 H2 迁移并打包（生成 归源-便携版/ 与 .zip）
node release/portable/build-portable.mjs --build

# 2) 版本号与标签一致（frontend/package.json 的 version）
git tag vX.Y.Z && git push origin vX.Y.Z

# 3) 上传压缩包（体积约 230MB，包含出版用中文字体）
gh release create vX.Y.Z "C:/Users/HX/guiyuan-portable/归源-便携版.zip" \
  --title "归源 vX.Y.Z · Windows 便携版" --notes-file <发布说明.md>

# 4) 附上校验值，便于用户核对下载
sha256sum "C:/Users/HX/guiyuan-portable/归源-便携版.zip"
```

细节与包内结构见 [release/portable/README.md](release/portable/README.md)。

## 3. 架构地图

| 位置 | 职责 | 关键约定 |
| --- | --- | --- |
| `frontend/src/features/` | 12 个功能模块（导出、历史、冲突、校验、协作、出版……） | 按功能放代码，别在 `views/` 里堆逻辑 |
| `frontend/src/lib/` | 世系布局、亲属称谓、同步状态文案 | 布局改动必须带 `*.test.ts` |
| `frontend/src/components/` | 工作台与基础组件（`BaseButton`/`BaseTag`/`BaseDialog`） | 新按钮走 BaseButton，别自造 `.btn` |
| `frontend/share-viewer/` | 独立打包的离线加密查看器 | 与主应用分开构建 |
| `backend/.../controller/` | HTTP 层与鉴权边界 | 一律通过 `CurrentUserResolver` 取用户 |
| `backend/.../db/migration/` | **MySQL 迁移（唯一事实来源）** | 只增不改，改了要同步 H2 目录 |
| `backend/.../db/migration-h2/` | H2 迁移（由脚本生成，勿手改） | `node release/portable/build-h2-migrations.mjs` |
| `release/portable/` | 便携版打包器、启动器、说明页 | 启动器 `.bat` 保持纯 ASCII（cmd 会按 GBK 解析） |

### 双数据库的原因
服务端部署用 MySQL（Docker），单机便携版用嵌入式 H2（Windows 中文路径下 mysqld 会截断路径，实测不可用）。
两条迁移目录由生成脚本保持同步，**改 MySQL 迁移后必须重跑生成脚本**，否则打包会失败（`--check` 会拦住）。

## 4. 不要动的红线

- **`JWT_SECRET` 按原始 UTF-8 字节读取，不要改成 Base64 解码**：老部署用过 hex 与明文密钥，解码会静默换掉签名密钥。
- **`frontend/biome.json` 里 `.vue` 的 JS linter 处于关闭状态**：Biome 不解析 Vue 模板，会误报未使用；先别打开。
- **设计令牌**：颜色、间距、圆角、时延、z-index 只能用 `styles/tokens/` 里的令牌；`check-design-system.mjs` 会拦硬编码色值、越过 4px 尺度的间距、新旧混用的半文言文案（含 E2E 用例）。
- **`*_test` 的假数据别引用真实亲属信息**，样例全部是生成的。
- **端口与绑定**：便携版只绑 `127.0.0.1:8088`（H2），服务端部署由 nginx + Compose 负责；不要为省事把便携版绑定到 `0.0.0.0`。

## 5. 质量门（都已自动化，别绕过）

CI 四关：ESLint / Frontend Tests / Backend Tests / E2E Tests，全绿才允许打镜像与发版。

自研校验（都在 `npm run lint` 里，失败会给出精确文件与行号）：

| 脚本 | 拦住什么 |
| --- | --- |
| `frontend/scripts/check-design-system.mjs` | 未定义令牌、令牌 fallback、硬编码 hex、裸 `<select>`、复古混杂文案、E2E 文案漂移 |
| `frontend/scripts/check-repo-hygiene.mjs` | UTF-8 BOM、CRLF |
| `frontend/scripts/check-readme.mjs` | README 图片/锚点/命令失效、端到端用例数字漂移、Star History 指向错误仓库 |
| `backend` 内的 `*GuardTest` | 控制器契约（`@Positive`、禁裸 Map）、鉴权边界、JWT 密钥处理 |
| `H2SchemaMatchesEntitiesTest` | H2 迁移与实体映射是否一致（便携版运行期不再校验 schema） |

## 6. 已知限制（写进 README，也是你回来看时的清单）

- 复杂跨代/交叉血缘在部分传统布局下仍需人工核对；GEDCOM 导入是**追加**语义，重复导入会产生重复人物。
- 协作冲突：同一人物支持字段级对比解决；家庭结构或整谱版本冲突需人工处理后再保存。
- 便携版：未签名（首次运行会有 SmartScreen 提示）、首次启动约 20 秒、只支持本机访问、无自动更新。
- 出版字体随包分发（Hanazono / Jigmo / OFL 字体），许可见包内 `THIRD-PARTY-NOTICES.txt`。

## 7. 出问题先看哪里

| 现象 | 先看 |
| --- | --- |
| 便携版起不来 | `data/logs/app.log` 末 50 行；端口 8088 是否被占 |
| Docker 部署异常 | `docker compose ... logs backend`；`.env` 的 `JWT_SECRET` 是否 ≥32 字节 |
| CI 红在 lint | 报错会直接给文件名与行号，按提示改，别加 ignore |
| CI 红在 E2E | 先本地跑 `npm run test:e2e`；文案类断言已由 `check-readme.mjs` 与设计守卫前置拦截 |
| 数据/照片丢失 | `data/`（便携版）或 Compose 卷（服务端）是否整体备份过 |

## 8. 30 分钟内能做的最有价值的三件事

1. **跑一遍 `npm test` 与 `./mvnw test`**，确认基线是绿的（这是你判断"哪里被我改坏了"的唯一参照）。
2. **发一个新版本**（第 2 节四条命令），哪怕只改文档：让"能发版"这条链路保持活着。
3. **给 Issues 里最老的一条回一句话**：项目存活的信号不是代码量，是有人回话。

## 9. 如果你打算长期不再碰它

- 保持 tag 与 Release 完整（源码 + 便携包 + 校验值），这样别人能复现你的构建。
- 在仓库 About 里写清「维护状态：低维护 / 仅修安全问题」，比让人猜要好。
- 若决定不再维护，README 顶部加一行 archived 说明，并把已知限制置顶——这是对使用者最负责的做法。
