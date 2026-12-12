# 照片外部存储与存量迁移

照片内容通过 `BinaryStorage` 读写。默认的 `LocalBinaryStorage` 复用
`app.upload.dir`（环境变量 `APP_UPLOAD_DIR`，默认 `uploads`）；照片写入
`photos/<SHA-256 前两位>/<接下来两位>/<UUID>.bin`。同一张图片的每次克隆都有独立对象。
通用上传文件和公开头像也使用该存储根目录，原有文件名、URL 和鉴权方式保持不变。

## 部署与双读

1. 正常启动新版本，由 Flyway 执行 `V26__photo_external_storage.sql`。
2. 新照片只写文件，数据库保存 `storage_key`、`sha256` 和 `size_bytes`，`data` 为 NULL。
3. 读取时以非空 `storage_key` 为准；旧记录没有存储键时继续读 `data`。
   存储对象丢失或不可读时直接报错，不静默返回其他内容。
4. 默认部署的 `backend-uploads:/app/uploads` 已覆盖新照片目录，无需增加卷。
   自定义 `APP_UPLOAD_DIR` 时，必须让该路径落在持久卷内。

现有 `/api/photos/{id}` 与 `/api/shares/{token}/photos/{id}` 地址、照片 ID、MIME、
缓存头和权限检查保持不变。便携 JSON、SVG、离线分享 HTML 仍通过这些接口读取图片。

## 存量 BLOB 迁移

管理员可用下列接口查看进度并按批迁移（仅 `ADMIN` / `SUPER_ADMIN`，普通用户返回 403）：

```bash
# 查看仍留在数据库 BLOB 中的照片数与已外置的照片数
curl -s -H "Authorization: Bearer $TOKEN" \
  https://example.com/api/admin/photos/legacy-status
# => {"code":200,"message":"Success","data":{"legacyBlobCount":120,"externalStorageCount":80}}

# 每次迁移最多 batchSize 条（取值 1..200，默认 25；越界返回 400）
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  "https://example.com/api/admin/photos/migrate-legacy?batchSize=25"
# => {"code":200,"message":"Success","data":{"migrated":25,"remaining":95}}
```

反复调用迁移接口直到 `remaining` 为 0；每次调用都会以管理员身份写入
`MIGRATE_LEGACY_PHOTOS` 审计日志。

接口内部调用独立 Service 方法，也可在运维脚本或受控任务中直接使用：

```java
public int PhotoService.migrateLegacyBlobPhotos(int batchSize)
```

在受控的运维任务中注入 `PhotoService`，反复调用，例如：

```java
while (photoService.migrateLegacyBlobPhotos(25) > 0) {
    // 每次最多迁移 25 条；上一批已提交后才开始下一批。
}
```

每次仅批量查询 `storage_key IS NULL AND data IS NOT NULL` 的 ID；每条记录使用独立
事务和行锁，逐张读取 BLOB、写入独立文件、回读校验长度和 SHA-256，然后更新元数据并
清空 `data`。不会一次把整批照片载入内存。已迁移记录会被跳过，重新运行不会重复迁移。
HTTP 接口要求 `batchSize` 在 1..200 之间（默认 25），底层 Service 方法要求大于 0。

任一写入、校验或数据库提交失败会保留该条原始 BLOB，并在回滚后清理新对象；之前成功
提交的记录不受影响。处理磁盘空间或权限问题后可以重试。此步骤不删除 `photos.data`
列；待线上确认迁移完成后，再单独安排未来的物理删列迁移。

## 事务与文件清理

新对象先通过同目录临时文件和原子移动写入。其所属数据库事务回滚时删除新对象。
替换照片、清空头像、删除照片、人物、族谱或用户时，先删除数据库记录，再通过
`TransactionSynchronization.afterCommit` 删除旧文件；回滚不会误删旧文件。
照片清理只针对对应人物拥有的记录，克隆不会复用源对象的存储键。

提交后的文件删除失败会记录包含 `storageKey` 的警告，保留已提交的数据库结果。
运维可依据该键重试清理；不要按不完整数据库快照批量删除目录内容。

## 备份与恢复

管理员现有数据库备份仍是 SQL 文件。照片迁出后，SQL 仅包含照片元数据，**必须同时备份
整个 `app.upload.dir` 目录或其持久卷**，包括 `photos/`、`avatars/` 和历史上传文件。
在暂停写入与存量迁移的维护窗口内取得 SQL 和文件卷的一致副本；恢复时配套还原两者，
再开放应用流量。单独恢复 SQL 无法恢复已迁出的照片字节。

保留升级前的 SQL 和文件卷备份。需要退回不支持 `storage_key` 的旧应用版本时，应恢复
配套的升级前数据，不能让旧代码直接读取已经清空 BLOB 的新照片记录。
