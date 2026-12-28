# 归源 · Windows 离线桌面版

Tauri 2 桌面壳 + 本地 SQLite，让归源在一台 Windows 电脑上脱离服务器运行。当前定位是**单机离线（单人使用）**：不含多人协作、支谱挂载、归宗、认领审核、分享、GEDCOM 导入导出等在线能力（这些继续使用 Web 版）。

## 数据放在哪里

主窗口在 Rust 的 `setup` 里手动创建，启动时按顺序寻找**第一个可写**的数据根目录（避免在受限终端里因 AppData 不可写直接崩溃）：

1. `%APPDATA%\com.guiyuan.desktop\`（正常安装后的默认位置）
2. 程序同级的 `guiyuan-data\`（便携使用，或终端/沙箱拒绝写 AppData 时的回退位置；`tauri dev` 下是 `desktop/src-tauri/target/debug/guiyuan-data`）
3. `%TEMP%\guiyuan-desktop-data\`（最后兜底）

选中的数据根目录会在启动时打印到 stderr（`[guiyuan] 数据目录：...`）。不同位置的数据互不相通；如果发现族谱“不见了”，先确认这次启动用的是哪个数据目录。

- 数据库：`<数据根目录>\guiyuan_v2.db`（WAL 模式，`-wal` / `-shm` 为运行期伴随文件）
- 照片：`<数据根目录>\media\`（文件名是图片内容的 sha256，按内容去重）
- WebView2 缓存：`<数据根目录>\webview\`（通过 `data_directory` 显式指定，随数据根目录一起走）
- 数据库结构通过 `PRAGMA user_version` 管理：
  - 版本 1：`publications`、`person_photos`、`gallery_photos`、`gallery_photo_tags`
  - 版本 2：新增 `app_meta`（记录首次种子是否已创建等）
  - 0.1.0 的旧库 `user_version` 为 0，首次启动会按版本 1 基线识别并自动迁移到当前版本；迁移在事务内完成，失败会回滚。

## 备份与还原

- **完整备份（.gybackup，推荐）**：设置 → 本地备份与还原 →“下载完整备份”。文件是 JSON 文本，包含数据库（SQL）与全部被引用的照片文件（base64，文件名即 sha256），可在另一台电脑一次性还原。
  - 导出时逐张校验照片文件存在且 sha256 与数据库一致；缺图或内容不符会直接报错，不会生成“看起来完整”的备份。
  - 还原时先完整校验备份格式、SQL 白名单与每张照片内容，全部通过后才写照片并事务化还原数据库；任何一步失败都不会改动现有数据库。
- **旧版数据库 SQL（.sql）**：仅包含数据库，不含照片文件；还原后照片记录仍在，但照片文件需要在原 `media` 目录里。新版本仍可还原旧 `.sql`，但不再作为界面上的默认导出。
- 数据库还原只接受备份格式内的语句：固定表的全量 `DELETE` 与固定列清单的 `INSERT ... VALUES`；其它语句（`UPDATE`、`DROP`、`ATTACH`、`PRAGMA` 等）会被拒绝。
- JSON 草稿导入：会先提示确认覆盖当前族谱，再导入人物、版式设置、头像与相册照片（相册照片为**追加**语义，重复导入同一份草稿会产生重复的相册照片）。

## 从 Web 版迁移到桌面版

1. 在 Web 工作台打开族谱 → 导出 JSON（包含人物头像与相册照片）。
2. 在桌面版打开目标族谱 → 导入该 JSON（确认覆盖提示）。
3. 如只想迁移整库，请在 Web 端用数据库 + 上传卷备份，桌面版没有直接读取 Web 数据库的入口。

桌面版内的“下载完整备份”不要与 Web 端的 SQL 备份混用：Web 端的 SQL 是 MySQL 方言，桌面版只接受自己的 SQLite 备份格式。

## 并发与保存

- 整谱保存、增量补丁与元数据保存都携带 `revision`，与数据库当前修订号不一致时返回 409（“数据已过期，请刷新页面。”）。
- 单人原子保存携带 `expectedPersonVersion`，只锁这一个人物；版本不一致时返回 409 与服务器上最新的人物快照，前端按字段级冲突流程处理。
- 补丁保存会给实际改动过的人物递增行级版本（与 Web 后端 JPA `@Version` 语义一致）。
- 未知的接口路径返回 404 业务错误，不再以“成功但无数据”响应。

## 本地开发与构建

前置：Node.js 20+、Rust stable、Windows 上 Tauri 2 的 WebView2 运行时。

```bash
# 前端依赖
cd frontend && npm ci

# 桌面开发（Vite 以 desktop 模式运行在 1420 端口，Tauri 壳加载它）
cd desktop && npx --yes @tauri-apps/cli@2 dev

# 只构建前端桌面产物
cd frontend && npm run build:desktop

# Rust 单元测试
cd desktop/src-tauri && cargo test

# 前端桌面适配器测试
cd frontend && npx vitest run src/api/desktopAdapter.test.ts

# 构建 Windows 安装包（NSIS）
cd desktop && npx --yes @tauri-apps/cli@2 build --bundles nsis
```

> Windows 上如果 `cargo test` 报 `tempfile` 创建临时目录权限错误，请把 `TMP` / `TEMP` 指向仓库下有写权限的目录再运行，例如：
> `TMP=C:/Users/<you>/Desktop/guiyuan/desktop/src-tauri/target/tmp TEMP=$TMP cargo test`

> 如果 `tauri dev` 启动时报 `Failed to setup app: 拒绝访问。 (os error 5)`：说明当前终端（或它的沙箱）不允许进程在 `%APPDATA%` 下创建目录。当前版本会自动回退到程序同级的 `guiyuan-data`（见上文“数据放在哪里”）；若仍失败，请改用普通 PowerShell/CMD 或系统终端运行。

## 发版检查清单

每次发布安装包前在干净环境（或未安装过的新用户配置目录）执行：

1. `cd desktop/src-tauri && cargo test` 全部通过（覆盖 schema 迁移、完整备份 / 还原、恶意 SQL 拒绝、并发冲突）。
2. `cd frontend && npx vitest run src/api/desktopAdapter.test.ts src/api/http.test.ts src/api/publication.test.ts` 通过；`npx vue-tsc --noEmit` 通过。
3. 安装上一公开版本 → 建谱、上传头像与相册照片、编辑 → 关闭重开数据仍在。
4. 用上一版本的数据副本升级安装当前安装包：启动后旧族谱可打开、可编辑、可导出。
5. 下载完整备份 → 在新电脑（或清空数据目录）还原 → 族谱内容、头像、相册照片与标签齐全。
6. 导入一份含相册照片的 JSON 草稿：先弹出覆盖确认，再完成导入；相册照片与标签出现在相册中。
7. 确认安装包版本号与 `desktop/src-tauri/Cargo.toml`、`tauri.conf.json` 一致，且可追溯到提交。

## 维护约定

- 改表结构时：递增 `desktop/src-tauri/src/db.rs` 的 `CURRENT_SCHEMA_VERSION` 并追加迁移步骤，同时补充“旧版本数据库升级”的单元测试；不要修改已发布版本的建表语义。
- 导入 / 还原相关代码只允许按白名单处理备份语句；新增备份表时同步更新 `BACKUP_TABLE_COLUMNS`、`export_sql_backup` 与前端适配器测试。
- 新接口在前端出现时：要么在 `frontend/src/api/desktopAdapter.ts` 里实现本地映射，要么显式返回“不支持”的业务错误；不要让它落到兜底分支。
- 依赖更新按需进行，优先处理数据损坏、无法启动、无法还原等问题。
