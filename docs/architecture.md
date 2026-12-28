# 归源架构与领域说明

> 面向接手维护者的精简说明：先看领域词汇与数据模型，再看分支归宗、协作认领与出版导出三条主链路。部署与运维见 [release/README.md](../release/README.md)，质量门与红线见 [MAINTAINING.md](../MAINTAINING.md)。

## 1. 形态与边界

- 主形态是**桌面浏览器的自部署 Web 工作台**：Vue 3 + Vite 前端、Spring Boot 3.3 后端（Java 17）、MySQL 8。
- 另提供 **Windows 单机离线桌面版**：Tauri 2 壳 + 本地 SQLite + 本地照片目录，复用同一套前端并通过 `frontend/src/api/desktopAdapter.ts` 把 HTTP 接口映射到 Tauri 命令；不含协作、支谱、GEDCOM 等在线能力，详见 [desktop/README.md](../desktop/README.md)。
- 不提供移动端 App / 手机专门适配，也不提供 Windows 便携包。
- 后端单元测试使用 H2 内存库（`ddl-auto=create-drop`）；生产与集成测试统一使用 MySQL 8，数据库结构的唯一事实来源是 `backend/src/main/resources/db/migration/`。

## 2. 领域词汇

| 词汇 | 含义 | 代码入口 |
| --- | --- | --- |
| 族谱（Publication） | 一份可独立修订、协作和出版的谱牒数据，包含人物、家庭、版式设置与修订号 | `Publication`、`PublicationService` |
| 人物（Person） | 族谱中的节点，保存姓名、性别、生卒、字号、宗支、附记、照片与挂载信息 | `Person`、`PersonProfileController` |
| 家庭（Family） | 配偶与子女的关系单元，支持再婚、外嫁、招婿及多父母关系（嗣、养、兼祧） | `Family`、`FamilyMember` |
| 支谱 / 挂载点 | 从总谱某一人物子树拆出的独立族谱；总谱对应人物成为挂载点并指向支谱根人物 | `BranchStewardshipService.splitBranch` |
| 分房基线 | 分房或上次归宗时保存的人物字段快照，用于归宗时的字段级三方合并 | `Publication.branchBaseJson` |
| 归宗同步 | 支谱负责人提交当前修订版本，总谱主修人验收后写回总谱 | `BranchSyncRequest`、`BranchStewardshipController` |
| 强制覆盖 | 人工核对后以支谱覆盖总谱并写审计日志 `BRANCH_FORCE_OVERWRITE` | `acceptSyncRequest(..., forceOverwrite=true)` |
| 人物认领 | 族人凭认领码或申请绑定族谱中的人物，获得该族谱只读权限并提交资料修订 | `PersonClaim`、`PersonClaimInvite`、`PersonClaimService` |
| 审核（变更申请） | 认领人提交的人物资料修改，经族谱所有者/管理员通过或驳回后生效 | `ChangeRequest`、`ReviewService` |
| 协作角色 | `OWNER` 所有者（管理权限与验收）、`EDITOR` 协编者（可编辑）、`VIEWER` 只读（认领后自动授予） | `PublicationAccess`、`PublicationAuthorizationService` |

## 3. 数据模型概览

- **账号与权限**：`users` 保存平台角色（`USER` / `ADMIN` / `SUPER_ADMIN`）与密码；`publication_access` 按 `(publication_id, user_id)` 保存族谱内角色 `OWNER` / `EDITOR` / `VIEWER` 与脱敏配置。
- **族谱内容**：`publications` 保存标题、副标题、修订号、当前焦点家庭、分房基线 JSON 与乐观锁；`persons` 按 `(publication_id, person_id)` 保存人物，带行级版本 `row_version` 用于并发保存检测；`families` / `family_members` 保存家庭与成人、子女关系及排序。
- **分支归宗**：`branch_sync_requests` 记录支谱、总谱、挂载节点、目标修订号、状态（`PENDING` / `ACCEPTED` / `REJECTED`）与审核人。挂载信息保存在总谱人物的 `is_mount_point`、`target_publication_id`、`target_root_person_id`。
- **认领与审核**：`person_claims` 记录人物认领状态（`PENDING` / `ACTIVE` / `REVOKED`），`person_claim_invites` 保存一次性认领码与有效期；`change_requests` 保存字段级修改申请（`pending` / `approved` / `rejected`）、提交人、审核人、拒绝原因。
- **存储与审计**：`photos` / `uploaded_files` 保存照片与文件元数据（照片外置存储说明见 [backend/PHOTO_STORAGE.md](../backend/PHOTO_STORAGE.md)）；`audit_logs` 记录关键操作（备份还原、强制覆盖、管理员操作等）。

## 4. 分支协作与冲突恢复

1. **分房裂变**：`POST /api/publications/{masterPubId}/branches/split` 复制指定人物子树生成支谱，原节点变为挂载点，并写入支谱 `branchBaseJson` 基线。
2. **支谱修订与提交**：支谱编辑人员保存修改（修订号递增），在工作台人物抽屉的「支谱归宗同步」面板提交 `POST /api/publications/{branchPubId}/sync-requests`。
3. **验收合并**：总谱主修人/管理员在「验收申请」中采纳 `POST /api/publications/{masterPubId}/sync-requests/{id}/accept`：
   - 按基线做人物字段和家庭关系三方比较（总谱现值 / 支谱值 / 基线）：人物单侧字段改动自动并入；家庭成员、角色、关系类型、顺序或家庭模式出现分歧时返回 409 并列出冲突家庭，避免整组重写静默丢失关系；
   - 缺少分房基线的旧支谱默认拒绝自动合并，需要人工核对后使用 `force=true` 强制覆盖；强制覆盖会写入审计日志 `BRANCH_FORCE_OVERWRITE`；
   - 同时校验支谱修订号未变化、挂载关系未变化、支谱子树没有引用子树外人物，失败时整体回滚。
4. **驳回**：`POST .../sync-requests/{id}/reject` 将申请置为 `REJECTED`。
5. **测试位置**：后端集成测试 `BranchMergeBaseIntegrationTest` / `BranchStewardshipSyncIntegrationTest`；前端真实 MySQL 端到端用例 `frontend/e2e/specs/branch-sync.spec.ts`（自动合并、冲突拒绝、强制覆盖与审计）。

## 5. 认领、审核与权限

- **认领码闭环**：所有者生成一次性认领码（7 天有效）→ 已登录用户在族谱列表输入认领码兑换 → 自动创建 `ACTIVE` 认领并授予 `VIEWER` 权限；同一人物可被解除认领，解除时仅回收该族谱的只读权限。
- **资料修订审核**：已认领用户在「个人信息」提交字段修改 → 写入 `change_requests`（待审核期间不可再次提交）→ 所有者/管理员在审批中心通过（写入人物数据）或填写原因驳回。
- **权限边界**：`VIEWER` 只读；`EDITOR` 可编辑但不可管理访问权限/验收归宗；`OWNER` 拥有全部管理权限。VIEWER 默认隐藏在世者敏感字段并打码姓名；OWNER 可按协作关系的隐私配置明确调整。端到端用例见 `frontend/e2e/specs/collaboration-claim.spec.ts`。

## 6. 出版导出链路

所有出版格式共用 `frontend/src/features/book-editor/bookModel.ts` 产出的 `PublicationBookModel`：

- **模型内容**：谱序与家训、`editorialNotes`（凡例）、`generations`（分世人物小传）、外嫁支录、其他人物、`lineageRows`（世系表）与人名索引条目。
- **渲染器**：
  - `bookPublicationExport.ts`：Markdown 草稿（含凡例、世系表、传记、人名索引）；
  - `bookTypstExport.ts`：Typst 现代谱书（封面、目录、凡例、世系概览、世系表、分世正文、双栏人名索引），离线 `typst compile` 出 PDF；
  - `bookModernHtmlPreview.ts`：现代精装预览 HTML（可打印为 PDF）；
  - `bookGujiHtmlExport.ts`：古籍竖排线装书页 HTML（可打印为竖排 PDF）；
  - `bookWordExport.ts`：Word/WPS 可打开的 `.doc` 文档（HTML 兼容格式），可在 `BookEditorView` 的「Markdown 草稿」页签下载。
- **交互入口**：`frontend/src/views/BookEditorView.vue`（路由 `/book-editor/publication/:publicationId`）。
- **性能**：`frontend/perf/publication-open.test.ts` 在 CI 中验证 500 / 2000 / 5000 人布局与谱书模型构造耗时，以及纹理解析 LRU 上限；`frontend/e2e/specs/performance.spec.ts` 提供可选的 2000 人浏览器性能探针（`E2E_PERF=1`）。

## 7. 运行与质量门速查

| 项目 | 命令 / 位置 |
| --- | --- |
| 前端单测 / 构建 / Lint | `cd frontend && npm run test && npm run build && npm run lint` |
| 前端变异测试 | `cd frontend && npm run mutation:check`（Stryker 配置 `frontend/stryker.config.mjs`） |
| 后端测试 | `cd backend && ./mvnw test`（H2 默认档，跳过带 `mysql` 标签的真库用例） |
| 后端 MySQL 8 真库档 | `cd backend && ./mvnw test -Pmysql-it`（只跑 `@Tag("mysql")`，需要 `DB_URL` 指向 MySQL 8） |
| 主 E2E | `cd frontend && npm run test:e2e`（需后端 + MySQL + 前端） |
| 备份还原演练 E2E | `cd frontend && npm run test:e2e:backup`（需后端环境含 `mysqldump` / `mysql` 客户端） |
| CI | `.github/workflows/ci.yml`：ESLint、Frontend Tests、Backend Tests、Mutation、E2E（含分支归宗、认领审阅、备份还原演练） |
