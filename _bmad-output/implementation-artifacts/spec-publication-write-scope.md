---
title: '阻止局部保存覆盖未编辑的族谱数据'
type: 'bugfix'
created: '2026-12-27'
status: 'done'
baseline_commit: '74215224a286aa7a417377af738d84bddae35aac'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason=经用户确认后保持不变>

## Intent

**问题：** 单人保存可以跨过他人的修订，客户端却把未更新的整谱当成最新副本；桌面端还可能在校验单人后用旧副本替换整谱。

**方案：** 区分单人写入成功和整谱同步成功。补丁只发送改动过的元数据，桌面单人写入只合并目标人物资料。

## Boundaries & Constraints

**始终：** 保留未提交修改、草稿和现有冲突处理；只用测试数据。失败用例先于生产修复。

**需先确认：** 数据迁移、改变归宗规则、自动覆盖冲突。

**不做：** 不换技术栈，不做跨端自动同步，不提交无关文件。

## I/O & Edge-Case Matrix

| 场景 | 输入 | 期望 | 异常处理 |
|---|---|---|---|
| 跳号 | 整谱第 5 版，单人回包第 7 版 | 更新人物令牌，不把整谱基线抬到 7 | 后续结构或全量写入必须拒绝旧副本，保留本地草稿 |
| 连续保存 | 第 5 版单人写到第 6 版 | 后续补丁正常提交 | 同一人版本不符走人物冲突 |
| 增量 | 只加孩子，或只清空副标题 | 省略未改元数据，保留显式清空 | 不把省略当清空 |
| 桌面交错 | 两份旧副本分别改不同人物 | 两人修改均保留，家庭、谱名、设置不变 | 同人陈旧版本拒绝且不写入 |

</frozen-after-approval>

## Code Map

- `frontend/src/composables/usePublicationPersistence.ts`：保存、覆盖重试与草稿共用整谱基线。
- `frontend/src/features/persistence/publicationPatch.ts`、`personAtomicSave.ts`：实体签名、元数据比较与基线推进。
- `frontend/src/api/desktopAdapter.ts`：内存实现和桌面补丁、单人请求。
- `desktop/src-tauri/src/db.rs`：保存时读取当前 JSON，使用数据库修订号条件写入。
- `backend/src/main/java/com/genealogy/server/service/PublicationService.java`：沿用整谱版本检查和可选元数据契约。

## Tasks & Acceptance

**执行：**
- [x] 在 `frontend/src/composables/usePublicationPersistence.personVersion.test.ts`、`frontend/src/features/persistence/publicationPatch.test.ts`、`frontend/src/api/desktopAdapter.test.ts` 和 `desktop/src-tauri/src/db.rs` 覆盖矩阵。
- [x] 在 `usePublicationPersistence.ts` 修正单人回包对整谱基线的影响，覆盖重试、在途修改和后续全量保存。
- [x] 在 `publicationPatch.ts`、`personAtomicSave.ts` 和 `desktopAdapter.ts` 按变更生成并应用可选元数据。
- [x] 在 `desktopAdapter.ts` 和 `db.rs` 限制人物写入范围，由存储端维护版本，保留结构与无关资料。

**验收：**
- 给定甲已改谱名，乙改小传再加孩子，结果必须保留甲的谱名；若不能安全提交，乙能看到冲突且可取回输入。
- 给定另一个人物未被改动，连续单人编辑时仍可独立保存，不因整谱跳号无条件锁死编辑器。

## Spec Change Log

- 独立回放确认旧副本会覆盖谱名；修复后增量、全量和自动保存均进入冲突，未提交的孩子保留在草稿中。
- 复查又在两端复现删除后恢复同一 ID 时的旧请求覆盖。增加重建版本保护和审计记录测试，不改数据库结构。

## Verification

- 前端运行 `npm run test`、`npm run build`、`npm run lint`、`npm run biome:check`，核查回归及原有问题。
- 桌面运行 `cargo test --lib`，使用内存 SQLite。核对 `git diff --check`，未执行的测试单独说明。

2026-12-27 验收：前端 837 项、后端默认 H2 档 601 项、桌面 26 项全部通过。前端构建、Lint、Biome、差异检查通过。使用同一组数据回放增量、整谱、自动保存、两人交错写入和删除恢复后的延迟请求均符合预期。

未验证真实 MySQL 8、双浏览器端到端或桌面多进程场景。桌面删除记录无法追溯升级前已删除的 ID。冲突草稿供人工恢复，不自动合并关系。

## Suggested Review Order

**版本与补丁**

- 只有连续的单人回包才推进整谱基线。
  [`usePublicationPersistence.ts:271`](../../frontend/src/composables/usePublicationPersistence.ts#L271)

- 区分元数据未修改和显式清空。
  [`publicationPatch.ts:151`](../../frontend/src/features/persistence/publicationPatch.ts#L151)

- 只确认请求发出时的目标人物。
  [`personAtomicSave.ts:170`](../../frontend/src/features/persistence/personAtomicSave.ts#L170)

**桌面和 Web 的写入保护**

- 只合并目标人物的资料字段。
  [`db.rs:559`](../../desktop/src-tauri/src/db.rs#L559)

- 保留被删人物的末次版本，恢复时递增。
  [`db.rs:600`](../../desktop/src-tauri/src/db.rs#L600)

- 内存存储使用同样的删除恢复规则。
  [`desktopAdapter.ts:203`](../../frontend/src/api/desktopAdapter.ts#L203)

- 以已核对的整谱修订号生成重建人物的初始版本。
  [`PublicationService.java:207`](../../backend/src/main/java/com/genealogy/server/service/PublicationService.java#L207)

- 防止重建行复用初始令牌。
  [`PublicationPersonWriter.java:257`](../../backend/src/main/java/com/genealogy/server/service/PublicationPersonWriter.java#L257)

- 未提交谱名时，审计记录使用族谱编号。
  [`PublicationController.java:265`](../../backend/src/main/java/com/genealogy/server/controller/PublicationController.java#L265)

**验收测试**

- 检查跳号后的自动保存冲突和草稿。
  [`usePublicationPersistence.personVersion.test.ts:105`](../../frontend/src/composables/usePublicationPersistence.personVersion.test.ts#L105)

- 还原备份后旧请求仍应被拒绝。
  [`desktopAdapter.test.ts:80`](../../frontend/src/api/desktopAdapter.test.ts#L80)

- 用内存 SQLite 验证重复恢复。
  [`db.rs:2352`](../../desktop/src-tauri/src/db.rs#L2352)

- 检验跨版本改小传、家庭补丁以及删除重建。
  [`PublicationPatchIntegrationTest.java:153`](../../backend/src/test/java/com/genealogy/server/integration/PublicationPatchIntegrationTest.java#L153)
