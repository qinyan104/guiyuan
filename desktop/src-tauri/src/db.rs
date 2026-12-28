use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

use crate::media;

/// 当前 SQLite 结构版本；每次变更表结构都要递增并追加一个迁移步骤。
pub const CURRENT_SCHEMA_VERSION: i64 = 2;

pub const BACKUP_FORMAT: &str = "guiyuan-desktop-backup";
pub const BACKUP_VERSION: u32 = 1;

pub const CONFLICT_REVISION_MESSAGE: &str = "数据已过期，请刷新页面。";
pub const CONFLICT_PERSON_MESSAGE: &str = "该人物已被他人修改，请刷新后重试。";

/// 供 Tauri 命令返回的结构化错误。前端据 `code` 区分并发冲突（409）与普通失败。
#[derive(Debug, Clone, Serialize)]
pub struct CommandError {
    pub code: u16,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
}

impl CommandError {
    pub fn internal(message: impl Into<String>) -> Self {
        Self {
            code: 500,
            message: message.into(),
            data: None,
        }
    }

    pub fn conflict(message: impl Into<String>, data: Option<Value>) -> Self {
        Self {
            code: 409,
            message: message.into(),
            data,
        }
    }
}

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    T: Default + Deserialize<'de>,
    D: Deserializer<'de>,
{
    let opt = Option::deserialize(deserializer)?;
    Ok(opt.unwrap_or_default())
}

fn deserialize_optional_nullable<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: Deserializer<'de>,
{
    Ok(Some(Option::deserialize(deserializer)?))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicationSummary {
    pub id: i64,
    pub revision: i64,
    pub title: String,
    pub subtitle: String,
    pub description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub info: Option<Value>,
    pub access_role: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_updated_by: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicationLoadResult {
    pub id: i64,
    pub revision: i64,
    pub publication: Value,
    pub settings: Value,
    pub access_role: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePublicationPayload {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub title: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub subtitle: String,
    pub publication: Value,
    pub settings: Value,
    #[serde(default)]
    pub info: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavePublicationPayload {
    pub id: i64,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub title: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub subtitle: String,
    pub publication: Value,
    pub settings: Value,
    /// 省略 = 保留原 info；显式 null = 清空；有值 = 覆盖。
    #[serde(default, deserialize_with = "deserialize_optional_nullable")]
    pub info: Option<Option<Value>>,
    /// 整谱保存的乐观锁期望版本；不传则跳过检查（仅用于兼容旧调用与内部写入）。
    #[serde(default)]
    pub expected_revision: Option<i64>,
    /// 人物行级乐观锁：与 expected_person_version 一起传入时只校验这一个人物。
    #[serde(default)]
    pub expected_person_id: Option<String>,
    #[serde(default)]
    pub expected_person_version: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedIdResponse {
    pub id: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavePublicationResponse {
    pub new_revision: i64,
    pub person_versions: HashMap<String, i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadPersonPhotoPayload {
    pub publication_id: i64,
    pub person_id: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub mime_type: String,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaDataResponse {
    pub mime_type: String,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FamilyPhotoTagItem {
    pub id: i64,
    pub person_id: String,
    pub person_name: String,
    pub pos_x: f64,
    pub pos_y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FamilyPhotoItem {
    pub id: i64,
    pub publication_id: i64,
    pub image_url: String,
    pub title: String,
    pub taken_year: Option<i64>,
    pub taken_date: String,
    pub location: String,
    pub story: String,
    pub uploaded_by: String,
    pub created_at: String,
    pub tags: Vec<FamilyPhotoTagItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadGalleryPhotoPayload {
    pub pub_id: i64,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub title: String,
    #[serde(default)]
    pub taken_year: Option<i64>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub taken_date: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub location: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub story: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub mime_type: String,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateGalleryPhotoPayload {
    pub pub_id: i64,
    pub photo_id: i64,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default, deserialize_with = "deserialize_optional_nullable")]
    pub taken_year: Option<Option<i64>>,
    #[serde(default)]
    pub taken_date: Option<String>,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub story: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddGalleryTagPayload {
    pub pub_id: i64,
    pub photo_id: i64,
    pub person_id: String,
    pub person_name: String,
    pub pos_x: f64,
    pub pos_y: f64,
}

/// 版本 1 基线结构（0.1.0 发行版即此结构，且当时未写 user_version）。
const SCHEMA_V1_SQL: &str = "
         CREATE TABLE IF NOT EXISTS publications (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             title TEXT NOT NULL,
             subtitle TEXT NOT NULL DEFAULT '',
             revision INTEGER NOT NULL DEFAULT 1,
             publication_json TEXT NOT NULL,
             settings_json TEXT NOT NULL,
             info_json TEXT,
             created_at TEXT NOT NULL,
             updated_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS person_photos (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             publication_id INTEGER NOT NULL,
             person_id TEXT NOT NULL,
             mime_type TEXT NOT NULL,
             file_path TEXT NOT NULL,
             sha256 TEXT NOT NULL,
             created_at TEXT NOT NULL,
             FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE
         );
         CREATE TABLE IF NOT EXISTS gallery_photos (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             publication_id INTEGER NOT NULL,
             title TEXT NOT NULL,
             taken_year INTEGER,
             taken_date TEXT NOT NULL DEFAULT '',
             location TEXT NOT NULL DEFAULT '',
             story TEXT NOT NULL DEFAULT '',
             mime_type TEXT NOT NULL,
             file_path TEXT NOT NULL,
             sha256 TEXT NOT NULL,
             created_at TEXT NOT NULL,
             FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE
         );
         CREATE TABLE IF NOT EXISTS gallery_photo_tags (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             photo_id INTEGER NOT NULL,
             person_id TEXT NOT NULL,
             person_name TEXT NOT NULL,
             pos_x REAL NOT NULL,
             pos_y REAL NOT NULL,
             FOREIGN KEY (photo_id) REFERENCES gallery_photos(id) ON DELETE CASCADE
         );
         CREATE INDEX IF NOT EXISTS idx_person_photos_pub ON person_photos(publication_id);
         CREATE INDEX IF NOT EXISTS idx_gallery_pub ON gallery_photos(publication_id);
         CREATE INDEX IF NOT EXISTS idx_gallery_tags_photo ON gallery_photo_tags(photo_id);";

/// 初始化数据库并按 `PRAGMA user_version` 逐步迁移到 {@link CURRENT_SCHEMA_VERSION}。
///
/// 旧版 0.1.0 的数据库从未写过 user_version（为 0），但 4 张业务表已经存在；
/// 这里把 user_version=0 统一视为版本 1 基线，再往上迁移，保证旧资料可直接沿用。
pub fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA busy_timeout = 5000;
         PRAGMA foreign_keys = ON;",
    )
    .map_err(|e| format!("初始化 SQLite 失败：{e}"))?;

    let mut version: i64 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| format!("读取数据库版本失败：{e}"))?;

    if version > CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "数据库版本（{version}）高于当前程序支持的版本（{CURRENT_SCHEMA_VERSION}），请升级归源后再打开"
        ));
    }

    if version == 0 {
        conn.execute_batch(&format!(
            "BEGIN IMMEDIATE;{SCHEMA_V1_SQL}
             PRAGMA user_version = 1;
             COMMIT;"
        ))
        .map_err(|e| {
            let _ = conn.execute_batch("ROLLBACK;");
            format!("初始化数据库结构失败：{e}")
        })?;
        version = 1;
    }

    if version < 2 {
        // 迁移 1 -> 2：应用元数据表（记录首次种子是否已创建等）。
        conn.execute_batch(
            "BEGIN IMMEDIATE;
             CREATE TABLE IF NOT EXISTS app_meta (
                 key TEXT PRIMARY KEY,
                 value TEXT NOT NULL
             );
             PRAGMA user_version = 2;
             COMMIT;",
        )
        .map_err(|e| {
            let _ = conn.execute_batch("ROLLBACK;");
            format!("迁移数据库到版本 2 失败：{e}")
        })?;
        version = 2;
    }

    debug_assert_eq!(version, CURRENT_SCHEMA_VERSION);
    Ok(())
}

pub fn get_app_meta(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM app_meta WHERE key = ?1",
        params![key],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| format!("读取应用元数据失败：{e}"))
}

pub fn set_app_meta(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO app_meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| format!("写入应用元数据失败：{e}"))?;
    Ok(())
}

fn collect_person_versions(publication: &Value) -> HashMap<String, i64> {
    let mut out = HashMap::new();
    if let Some(people) = publication.get("people").and_then(Value::as_object) {
        for (pid, p) in people {
            let rv = p.get("rowVersion").and_then(Value::as_i64).unwrap_or(1);
            out.insert(pid.clone(), rv);
        }
    }
    out
}

pub fn list_publications(conn: &Connection) -> Result<Vec<PublicationSummary>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, revision, title, subtitle, info_json, created_at, updated_at
             FROM publications ORDER BY updated_at DESC",
        )
        .map_err(|e| format!("查询族谱列表失败：{e}"))?;

    let rows = stmt
        .query_map([], |row| {
            let id: i64 = row.get(0)?;
            let revision: i64 = row.get(1)?;
            let title: String = row.get(2)?;
            let subtitle: String = row.get(3)?;
            let info_json: Option<String> = row.get(4)?;
            let created_at: String = row.get(5)?;
            let updated_at: String = row.get(6)?;
            let info: Option<Value> = info_json
                .as_deref()
                .and_then(|s| serde_json::from_str::<Value>(s).ok());
            let description = info
                .as_ref()
                .and_then(|v| v.get("description"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            Ok(PublicationSummary {
                id,
                revision,
                title,
                subtitle,
                description,
                info,
                access_role: "OWNER".to_string(),
                created_at,
                updated_at,
                last_updated_by: "本地用户".to_string(),
            })
        })
        .map_err(|e| format!("读取族谱列表失败：{e}"))?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| format!("解析族谱行失败：{e}"))?);
    }
    Ok(out)
}

pub fn load_publication(conn: &Connection, id: i64) -> Result<PublicationLoadResult, String> {
    let (revision, title, subtitle, pub_json, settings_json): (
        i64,
        String,
        String,
        String,
        String,
    ) = conn
        .query_row(
            "SELECT revision, title, subtitle, publication_json, settings_json
             FROM publications WHERE id = ?1",
            params![id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .map_err(|_| format!("未找到族谱 #{id}"))?;

    // 解析失败必须显式报错：绝不能把损坏的数据当作空族谱返回，
    // 否则界面的自动保存可能用空内容覆盖掉唯一一份原始数据。
    let mut publication: Value = serde_json::from_str(&pub_json)
        .map_err(|e| format!("族谱 #{id} 的数据已损坏，无法读取：{e}"))?;
    // 历史 JSON 中的标题可能滞后，必须以列表使用的摘要列为准。
    let doc = publication
        .as_object_mut()
        .ok_or_else(|| format!("族谱 #{id} 的数据格式错误"))?;
    doc.remove(DELETED_VERSIONS);
    doc.insert("title".into(), Value::String(title));
    doc.insert("subtitle".into(), Value::String(subtitle));
    let settings: Value = serde_json::from_str(&settings_json)
        .map_err(|e| format!("族谱 #{id} 的版式设置已损坏，无法读取：{e}"))?;

    Ok(PublicationLoadResult {
        id,
        revision,
        publication,
        settings,
        access_role: "OWNER".to_string(),
    })
}

pub fn create_publication(
    conn: &Connection,
    mut payload: CreatePublicationPayload,
) -> Result<CreatedIdResponse, String> {
    if let Some(doc) = payload.publication.as_object_mut() {
        doc.remove(DELETED_VERSIONS);
    }
    let now = Utc::now().to_rfc3339();
    let title = if payload.title.trim().is_empty() {
        "未命名族谱".to_string()
    } else {
        payload.title.trim().to_string()
    };
    let pub_json =
        serde_json::to_string(&payload.publication).map_err(|e| format!("序列化族谱失败：{e}"))?;
    let settings_json =
        serde_json::to_string(&payload.settings).map_err(|e| format!("序列化设置失败：{e}"))?;
    let info_json = payload
        .info
        .as_ref()
        .and_then(|v| serde_json::to_string(v).ok());

    conn.execute(
        "INSERT INTO publications (title, subtitle, revision, publication_json, settings_json, info_json, created_at, updated_at)
         VALUES (?1, ?2, 1, ?3, ?4, ?5, ?6, ?7)",
        params![title, payload.subtitle, pub_json, settings_json, info_json, now, now],
    )
    .map_err(|e| format!("创建族谱失败：{e}"))?;

    Ok(CreatedIdResponse {
        id: conn.last_insert_rowid(),
    })
}

// 删除记录仅存储在数据库 JSON 中，不下发给编辑器，也不信任客户端传入的同名字段。
const DELETED_VERSIONS: &str = "__deletedPersonVersions";
const MAX_SAFE_VERSION: i64 = (1_i64 << 53) - 1;

fn checked_version(value: &Value) -> Result<i64, CommandError> {
    value
        .as_i64()
        .filter(|n| (0..=MAX_SAFE_VERSION).contains(n))
        .ok_or_else(|| CommandError::internal("版本号无效"))
}

fn next_version(version: i64) -> Result<i64, CommandError> {
    if !(0..MAX_SAFE_VERSION).contains(&version) {
        return Err(CommandError::internal("版本号无效或已溢出"));
    }
    Ok(version + 1)
}

type JsonObject = serde_json::Map<String, Value>;

fn stored_version(person: &JsonObject) -> Result<i64, CommandError> {
    person.get("rowVersion").map_or(Ok(1), checked_version)
}

fn validate_profile(
    profile: &JsonObject,
    previous: Option<&JsonObject>,
) -> Result<(), CommandError> {
    if profile
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .is_empty()
    {
        return Err(CommandError::internal("人物姓名无效"));
    }
    // 旧库可能没有性别，但不能用残缺的资料抹掉已有性别。
    match profile.get("gender") {
        None if previous.and_then(|p| p.get("gender")).is_none() => Ok(()),
        Some(value) if matches!(value.as_str(), Some("male" | "female" | "unknown")) => Ok(()),
        _ => Err(CommandError::internal("人物性别无效")),
    }
}

// 与 PersonAtomicPayload 一致。身份、家庭、挂载和未知扩展字段都只取数据库当前值。
const PROFILE_FIELDS: &[&str] = &[
    "name",
    "gender",
    "birth",
    "death",
    "birthYear",
    "deathYear",
    "birthCalendar",
    "deathCalendar",
    "deceased",
    "age",
    "titleName",
    "clan",
    "note",
    "highlightRole",
    "avatarUrl",
];

fn merge_person_profile(
    current: &mut Value,
    incoming: &Value,
    person_id: &str,
    expected_version: i64,
) -> Result<i64, CommandError> {
    let person = current
        .get_mut("people")
        .and_then(|people| people.get_mut(person_id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| CommandError::internal(format!("未找到人物：{person_id}")))?;
    let version = stored_version(person)?;
    if version != expected_version {
        person.insert("rowVersion".into(), Value::from(version));
        return Err(CommandError::conflict(
            CONFLICT_PERSON_MESSAGE,
            Some(serde_json::json!({
                "personId": person_id, "personVersion": version, "person": person
            })),
        ));
    }
    let profile = incoming
        .get("people")
        .and_then(|people| people.get(person_id))
        .and_then(Value::as_object)
        .ok_or_else(|| CommandError::internal(format!("缺少人物资料：{person_id}")))?;
    validate_profile(profile, Some(person))?;
    // 桌面适配器发送完整的资料快照，清空的可选字段会被 JSON 序列化省略。
    for &key in PROFILE_FIELDS {
        if let Some(value) = profile.get(key) {
            person.insert(key.into(), value.clone());
        } else {
            person.remove(key);
        }
    }
    let next = next_version(version)?;
    person.insert("rowVersion".into(), Value::from(next));
    Ok(next)
}

/// 全量及补丁共用：只为删除的人物保留末次令牌，恢复时继续递增。
fn assign_person_versions(current: &mut Value, incoming: &mut Value) -> Result<(), CommandError> {
    let mut deleted = match current
        .as_object_mut()
        .and_then(|doc| doc.remove(DELETED_VERSIONS))
    {
        Some(Value::Object(versions)) => versions,
        None => JsonObject::new(),
        _ => return Err(CommandError::internal("已删除人物版本表无效")),
    };
    let existing = current
        .get_mut("people")
        .and_then(Value::as_object_mut)
        .ok_or_else(|| CommandError::internal("原人物表无效"))?;
    let doc = incoming
        .as_object_mut()
        .ok_or_else(|| CommandError::internal("族谱格式错误"))?;
    doc.remove(DELETED_VERSIONS);
    let people = doc
        .get_mut("people")
        .and_then(Value::as_object_mut)
        .ok_or_else(|| CommandError::internal("人物表无效"))?;
    for (id, previous) in existing.iter() {
        if !people.contains_key(id) {
            let old = previous
                .as_object()
                .ok_or_else(|| CommandError::internal("原人物资料无效"))?;
            deleted.insert(id.clone(), Value::from(stored_version(old)?));
        }
    }
    for (id, person) in people {
        let fields = person
            .as_object_mut()
            .ok_or_else(|| CommandError::internal(format!("人物资料无效：{id}")))?;
        fields.remove("rowVersion");
        let last = deleted.remove(id);
        let version = if let Some(previous) = existing.get_mut(id) {
            let old = previous
                .as_object_mut()
                .ok_or_else(|| CommandError::internal("原人物资料无效"))?;
            validate_profile(fields, Some(old))?;
            let version = stored_version(old)?;
            old.remove("rowVersion");
            if fields == old {
                version
            } else {
                next_version(version)?
            }
        } else {
            validate_profile(fields, None)?;
            match last {
                Some(value) => next_version(checked_version(&value)?)?,
                None => 1,
            }
        };
        fields.insert("rowVersion".into(), Value::from(version));
    }
    if !deleted.is_empty() {
        doc.insert(DELETED_VERSIONS.into(), Value::Object(deleted));
    }
    Ok(())
}

pub fn save_publication(
    conn: &Connection,
    mut payload: SavePublicationPayload,
) -> Result<SavePublicationResponse, CommandError> {
    let (existing_revision, existing_title, existing_info_json, existing_pub_json): (
        i64,
        String,
        Option<String>,
        String,
    ) = conn
        .query_row(
            "SELECT revision, title, info_json, publication_json FROM publications WHERE id = ?1",
            params![payload.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| CommandError::internal(format!("未找到族谱 #{}", payload.id)))?;

    // 整谱乐观锁：客户端带回的 revision 必须等于数据库当前 revision。
    if let Some(expected_revision) = payload.expected_revision {
        if expected_revision != existing_revision {
            return Err(CommandError::conflict(CONFLICT_REVISION_MESSAGE, None));
        }
    }

    let next_revision = next_version(existing_revision)?;
    let now = Utc::now().to_rfc3339();
    let mut current: Value = serde_json::from_str(&existing_pub_json).map_err(|e| {
        CommandError::internal(format!("族谱 #{} 的数据已损坏，无法读取：{e}", payload.id))
    })?;
    match (payload.expected_person_id, payload.expected_person_version) {
        (Some(id), Some(version)) if !id.is_empty() && (0..=MAX_SAFE_VERSION).contains(&version) => {
            let next = merge_person_profile(&mut current, &payload.publication, &id, version)?;
            // 仅回写合并后的 JSON；不触碰标题、简介和设置列。读写之间若又有写入则拒绝。
            let changed = conn
                .execute(
                    "UPDATE publications SET publication_json = ?2, revision = ?3, updated_at = ?4
                 WHERE id = ?1 AND revision = ?5",
                    params![
                        payload.id,
                        current.to_string(),
                        next_revision,
                        now,
                        existing_revision
                    ],
                )
                .map_err(|e| CommandError::internal(format!("保存人物失败：{e}")))?;
            if changed != 1 {
                return Err(CommandError::conflict(CONFLICT_REVISION_MESSAGE, None));
            }
            return Ok(SavePublicationResponse {
                new_revision: next_revision,
                person_versions: HashMap::from([(id, next)]),
            });
        }
        (None, None) => assign_person_versions(&mut current, &mut payload.publication)?,
        _ => return Err(CommandError::internal("缺少人物标识或版本号")),
    }
    let title = if payload.title.trim().is_empty() {
        if existing_title.trim().is_empty() {
            "未命名族谱".to_string()
        } else {
            existing_title
        }
    } else {
        payload.title.trim().to_string()
    };
    let pub_json = serde_json::to_string(&payload.publication)
        .map_err(|e| CommandError::internal(format!("序列化族谱失败：{e}")))?;
    let settings_json = serde_json::to_string(&payload.settings)
        .map_err(|e| CommandError::internal(format!("序列化设置失败：{e}")))?;
    let info_json = match payload.info {
        None => existing_info_json,
        Some(None) => None,
        Some(Some(v)) => Some(
            serde_json::to_string(&v)
                .map_err(|e| CommandError::internal(format!("序列化族谱信息失败：{e}")))?,
        ),
    };

    let changed = conn
        .execute(
            "UPDATE publications
             SET title = ?2, subtitle = ?3, revision = ?4, publication_json = ?5, settings_json = ?6, info_json = ?7, updated_at = ?8
             WHERE id = ?1 AND revision = ?9",
            params![
                payload.id,
                title,
                payload.subtitle,
                next_revision,
                pub_json,
                settings_json,
                info_json,
                now,
                existing_revision
            ],
        )
        .map_err(|e| CommandError::internal(format!("保存族谱失败：{e}")))?;
    if changed != 1 {
        return Err(CommandError::conflict(CONFLICT_REVISION_MESSAGE, None));
    }

    Ok(SavePublicationResponse {
        new_revision: next_revision,
        person_versions: collect_person_versions(&payload.publication),
    })
}

fn cleanup_unreferenced_file(conn: &Connection, media_dir: &Path, file_path: &str) {
    let c1: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM person_photos WHERE file_path = ?1",
            params![file_path],
            |r| r.get(0),
        )
        .unwrap_or(1);
    let c2: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM gallery_photos WHERE file_path = ?1",
            params![file_path],
            |r| r.get(0),
        )
        .unwrap_or(1);
    if c1 + c2 == 0 {
        media::remove_media_file(media_dir, file_path);
    }
}

pub fn delete_publication(conn: &Connection, media_dir: &Path, id: i64) -> Result<(), String> {
    let mut files = HashSet::new();
    if let Ok(mut stmt) = conn.prepare("SELECT file_path FROM person_photos WHERE publication_id = ?1") {
        if let Ok(rows) = stmt.query_map(params![id], |r| r.get::<_, String>(0)) {
            files.extend(rows.filter_map(Result::ok));
        }
    }
    if let Ok(mut stmt) = conn.prepare("SELECT file_path FROM gallery_photos WHERE publication_id = ?1") {
        if let Ok(rows) = stmt.query_map(params![id], |r| r.get::<_, String>(0)) {
            files.extend(rows.filter_map(Result::ok));
        }
    }

    conn.execute("DELETE FROM publications WHERE id = ?1", params![id])
        .map_err(|e| format!("删除族谱失败：{e}"))?;

    for fp in files {
        cleanup_unreferenced_file(conn, media_dir, &fp);
    }
    Ok(())
}

pub fn upload_person_photo(
    conn: &Connection,
    media_dir: &Path,
    payload: UploadPersonPhotoPayload,
) -> Result<CreatedIdResponse, String> {
    let stored = media::save_data_url(media_dir, &payload.data_url, &payload.mime_type)?;
    let now = Utc::now().to_rfc3339();
    if let Err(e) = conn.execute(
        "INSERT INTO person_photos (publication_id, person_id, mime_type, file_path, sha256, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            payload.publication_id,
            payload.person_id,
            stored.mime_type,
            stored.relative_path,
            stored.sha256,
            now
        ],
    ) {
        cleanup_unreferenced_file(conn, media_dir, &stored.relative_path);
        return Err(format!("保存人物照片失败：{e}"));
    }
    Ok(CreatedIdResponse {
        id: conn.last_insert_rowid(),
    })
}

pub fn get_person_photo(
    conn: &Connection,
    media_dir: &Path,
    photo_id: i64,
) -> Result<MediaDataResponse, String> {
    let (mime_type, file_path): (String, String) = conn
        .query_row(
            "SELECT mime_type, file_path FROM person_photos WHERE id = ?1",
            params![photo_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| format!("未找到照片 #{photo_id}"))?;
    let data_url = media::load_as_data_url(media_dir, &file_path, &mime_type)?;
    Ok(MediaDataResponse { mime_type, data_url })
}

fn load_tags_for_photo(conn: &Connection, photo_id: i64) -> Result<Vec<FamilyPhotoTagItem>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, person_id, person_name, pos_x, pos_y
             FROM gallery_photo_tags WHERE photo_id = ?1 ORDER BY id ASC",
        )
        .map_err(|e| format!("查询照片标签失败：{e}"))?;
    let rows = stmt
        .query_map(params![photo_id], |r| {
            Ok(FamilyPhotoTagItem {
                id: r.get(0)?,
                person_id: r.get(1)?,
                person_name: r.get(2)?,
                pos_x: r.get(3)?,
                pos_y: r.get(4)?,
            })
        })
        .map_err(|e| format!("读取照片标签失败：{e}"))?;
    let mut tags = Vec::new();
    for row in rows {
        tags.push(row.map_err(|e| format!("解析照片标签失败：{e}"))?);
    }
    Ok(tags)
}

pub fn list_gallery_photos(conn: &Connection, pub_id: i64) -> Result<Vec<FamilyPhotoItem>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, publication_id, title, taken_year, taken_date, location, story, created_at
             FROM gallery_photos WHERE publication_id = ?1 ORDER BY created_at DESC",
        )
        .map_err(|e| format!("查询家族相册失败：{e}"))?;

    let rows = stmt
        .query_map(params![pub_id], |r| {
            let id: i64 = r.get(0)?;
            let publication_id: i64 = r.get(1)?;
            Ok(FamilyPhotoItem {
                id,
                publication_id,
                image_url: format!("/api/publications/{publication_id}/gallery/{id}/image"),
                title: r.get(2)?,
                taken_year: r.get(3)?,
                taken_date: r.get(4)?,
                location: r.get(5)?,
                story: r.get(6)?,
                uploaded_by: "本地用户".to_string(),
                created_at: r.get(7)?,
                tags: Vec::new(),
            })
        })
        .map_err(|e| format!("读取家族相册失败：{e}"))?;

    let mut out = Vec::new();
    for row in rows {
        let mut item = row.map_err(|e| format!("解析相册照片失败：{e}"))?;
        item.tags = load_tags_for_photo(conn, item.id)?;
        out.push(item);
    }
    Ok(out)
}

pub fn upload_gallery_photo(
    conn: &Connection,
    media_dir: &Path,
    payload: UploadGalleryPhotoPayload,
) -> Result<FamilyPhotoItem, String> {
    let stored = media::save_data_url(media_dir, &payload.data_url, &payload.mime_type)?;
    let now = Utc::now().to_rfc3339();
    let title = if payload.title.trim().is_empty() {
        "家族照片".to_string()
    } else {
        payload.title.trim().to_string()
    };
    if let Err(e) = conn.execute(
        "INSERT INTO gallery_photos (publication_id, title, taken_year, taken_date, location, story, mime_type, file_path, sha256, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            payload.pub_id,
            title,
            payload.taken_year,
            payload.taken_date,
            payload.location,
            payload.story,
            stored.mime_type,
            stored.relative_path,
            stored.sha256,
            now
        ],
    ) {
        cleanup_unreferenced_file(conn, media_dir, &stored.relative_path);
        return Err(format!("保存相册照片失败：{e}"));
    }

    let id = conn.last_insert_rowid();
    Ok(FamilyPhotoItem {
        id,
        publication_id: payload.pub_id,
        image_url: format!("/api/publications/{}/gallery/{id}/image", payload.pub_id),
        title,
        taken_year: payload.taken_year,
        taken_date: payload.taken_date,
        location: payload.location,
        story: payload.story,
        uploaded_by: "本地用户".to_string(),
        created_at: now,
        tags: Vec::new(),
    })
}

pub fn update_gallery_photo(
    conn: &Connection,
    payload: UpdateGalleryPhotoPayload,
) -> Result<FamilyPhotoItem, String> {
    let existing = list_gallery_photos(conn, payload.pub_id)?
        .into_iter()
        .find(|p| p.id == payload.photo_id)
        .ok_or_else(|| "未找到相册照片".to_string())?;

    let title = payload.title.unwrap_or(existing.title);
    let taken_year = match payload.taken_year {
        Some(val) => val,
        None => existing.taken_year,
    };
    let taken_date = payload.taken_date.unwrap_or(existing.taken_date);
    let location = payload.location.unwrap_or(existing.location);
    let story = payload.story.unwrap_or(existing.story);

    conn.execute(
        "UPDATE gallery_photos SET title = ?3, taken_year = ?4, taken_date = ?5, location = ?6, story = ?7
         WHERE id = ?1 AND publication_id = ?2",
        params![
            payload.photo_id,
            payload.pub_id,
            title,
            taken_year,
            taken_date,
            location,
            story
        ],
    )
    .map_err(|e| format!("更新相册照片失败：{e}"))?;

    Ok(FamilyPhotoItem {
        title,
        taken_year,
        taken_date,
        location,
        story,
        ..existing
    })
}

pub fn delete_gallery_photo(
    conn: &Connection,
    media_dir: &Path,
    pub_id: i64,
    photo_id: i64,
) -> Result<(), String> {
    let file_path: Option<String> = conn
        .query_row(
            "SELECT file_path FROM gallery_photos WHERE id = ?1 AND publication_id = ?2",
            params![photo_id, pub_id],
            |r| r.get(0),
        )
        .ok();
    conn.execute(
        "DELETE FROM gallery_photos WHERE id = ?1 AND publication_id = ?2",
        params![photo_id, pub_id],
    )
    .map_err(|e| format!("删除相册照片失败：{e}"))?;
    if let Some(fp) = file_path {
        cleanup_unreferenced_file(conn, media_dir, &fp);
    }
    Ok(())
}

pub fn get_gallery_photo_image(
    conn: &Connection,
    media_dir: &Path,
    pub_id: i64,
    photo_id: i64,
) -> Result<MediaDataResponse, String> {
    let (mime_type, file_path): (String, String) = conn
        .query_row(
            "SELECT mime_type, file_path FROM gallery_photos WHERE id = ?1 AND publication_id = ?2",
            params![photo_id, pub_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "未找到相册照片".to_string())?;
    let data_url = media::load_as_data_url(media_dir, &file_path, &mime_type)?;
    Ok(MediaDataResponse { mime_type, data_url })
}

pub fn add_gallery_tag(
    conn: &Connection,
    payload: AddGalleryTagPayload,
) -> Result<FamilyPhotoTagItem, String> {
    if !payload.pos_x.is_finite() || !payload.pos_y.is_finite() {
        return Err("照片标签坐标无效".to_string());
    }
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM gallery_photos WHERE id = ?1 AND publication_id = ?2",
            params![payload.photo_id, payload.pub_id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if exists == 0 {
        return Err("未找到相册照片".to_string());
    }
    conn.execute(
        "INSERT INTO gallery_photo_tags (photo_id, person_id, person_name, pos_x, pos_y)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            payload.photo_id,
            payload.person_id,
            payload.person_name,
            payload.pos_x,
            payload.pos_y
        ],
    )
    .map_err(|e| format!("添加照片标签失败：{e}"))?;
    Ok(FamilyPhotoTagItem {
        id: conn.last_insert_rowid(),
        person_id: payload.person_id,
        person_name: payload.person_name,
        pos_x: payload.pos_x,
        pos_y: payload.pos_y,
    })
}

pub fn delete_gallery_tag(
    conn: &Connection,
    pub_id: i64,
    photo_id: i64,
    tag_id: i64,
) -> Result<(), String> {
    conn.execute(
        "DELETE FROM gallery_photo_tags
         WHERE id = ?1 AND photo_id = ?2
         AND EXISTS (SELECT 1 FROM gallery_photos WHERE id = ?2 AND publication_id = ?3)",
        params![tag_id, photo_id, pub_id],
    )
    .map_err(|e| format!("删除照片标签失败：{e}"))?;
    Ok(())
}

fn sql_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn sql_opt_quote(value: &Option<String>) -> String {
    match value {
        Some(v) => sql_quote(v),
        None => "NULL".to_string(),
    }
}

fn sql_opt_i64(value: Option<i64>) -> String {
    match value {
        Some(v) => v.to_string(),
        None => "NULL".to_string(),
    }
}

pub fn export_sql_backup(conn: &Connection) -> Result<String, String> {
    let mut out = String::new();
    out.push_str("-- Guiyuan Desktop SQLite Backup (database only; photo files are not included)\n");
    out.push_str(&format!("-- Exported at {}\n\n", Utc::now().to_rfc3339()));
    out.push_str("PRAGMA foreign_keys = OFF;\n");
    out.push_str("BEGIN TRANSACTION;\n");
    out.push_str("DELETE FROM gallery_photo_tags;\n");
    out.push_str("DELETE FROM gallery_photos;\n");
    out.push_str("DELETE FROM person_photos;\n");
    out.push_str("DELETE FROM publications;\n");
    out.push_str("DELETE FROM app_meta;\n\n");

    {
        let mut stmt = conn
            .prepare(
                "SELECT id, title, subtitle, revision, publication_json, settings_json, info_json, created_at, updated_at
                 FROM publications ORDER BY id ASC",
            )
            .map_err(|e| format!("导出族谱表失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, Option<String>>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                ))
            })
            .map_err(|e| format!("读取族谱表失败：{e}"))?;
        for row in rows {
            let (id, title, subtitle, rev, pub_json, settings_json, info_json, created_at, updated_at) =
                row.map_err(|e| format!("解析族谱行失败：{e}"))?;
            out.push_str(&format!(
                "INSERT INTO publications (id, title, subtitle, revision, publication_json, settings_json, info_json, created_at, updated_at) VALUES ({id}, {}, {}, {rev}, {}, {}, {}, {}, {});\n",
                sql_quote(&title),
                sql_quote(&subtitle),
                sql_quote(&pub_json),
                sql_quote(&settings_json),
                sql_opt_quote(&info_json),
                sql_quote(&created_at),
                sql_quote(&updated_at)
            ));
        }
    }

    {
        let mut stmt = conn
            .prepare(
                "SELECT id, publication_id, person_id, mime_type, file_path, sha256, created_at
                 FROM person_photos ORDER BY id ASC",
            )
            .map_err(|e| format!("导出人物照片表失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                ))
            })
            .map_err(|e| format!("读取人物照片表失败：{e}"))?;
        for row in rows {
            let (id, pub_id, person_id, mime, file_path, sha, created_at) =
                row.map_err(|e| format!("解析人物照片行失败：{e}"))?;
            out.push_str(&format!(
                "INSERT INTO person_photos (id, publication_id, person_id, mime_type, file_path, sha256, created_at) VALUES ({id}, {pub_id}, {}, {}, {}, {}, {});\n",
                sql_quote(&person_id),
                sql_quote(&mime),
                sql_quote(&file_path),
                sql_quote(&sha),
                sql_quote(&created_at)
            ));
        }
    }

    {
        let mut stmt = conn
            .prepare(
                "SELECT id, publication_id, title, taken_year, taken_date, location, story, mime_type, file_path, sha256, created_at
                 FROM gallery_photos ORDER BY id ASC",
            )
            .map_err(|e| format!("导出家族相册表失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, Option<i64>>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, String>(10)?,
                ))
            })
            .map_err(|e| format!("读取家族相册表失败：{e}"))?;
        for row in rows {
            let (id, pub_id, title, taken_year, taken_date, loc, story, mime, file_path, sha, created_at) =
                row.map_err(|e| format!("解析家族相册行失败：{e}"))?;
            out.push_str(&format!(
                "INSERT INTO gallery_photos (id, publication_id, title, taken_year, taken_date, location, story, mime_type, file_path, sha256, created_at) VALUES ({id}, {pub_id}, {}, {}, {}, {}, {}, {}, {}, {}, {});\n",
                sql_quote(&title),
                sql_opt_i64(taken_year),
                sql_quote(&taken_date),
                sql_quote(&loc),
                sql_quote(&story),
                sql_quote(&mime),
                sql_quote(&file_path),
                sql_quote(&sha),
                sql_quote(&created_at)
            ));
        }
    }

    {
        let mut stmt = conn
            .prepare(
                "SELECT id, photo_id, person_id, person_name, pos_x, pos_y
                 FROM gallery_photo_tags ORDER BY id ASC",
            )
            .map_err(|e| format!("导出照片标签表失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, f64>(4)?,
                    r.get::<_, f64>(5)?,
                ))
            })
            .map_err(|e| format!("读取照片标签表失败：{e}"))?;
        for row in rows {
            let (id, photo_id, person_id, person_name, pos_x, pos_y) =
                row.map_err(|e| format!("解析照片标签行失败：{e}"))?;
            let safe_x = if pos_x.is_finite() { pos_x } else { 0.0 };
            let safe_y = if pos_y.is_finite() { pos_y } else { 0.0 };
            out.push_str(&format!(
                "INSERT INTO gallery_photo_tags (id, photo_id, person_id, person_name, pos_x, pos_y) VALUES ({id}, {photo_id}, {}, {}, {safe_x}, {safe_y});\n",
                sql_quote(&person_id),
                sql_quote(&person_name)
            ));
        }
    }

    {
        let mut stmt = conn
            .prepare("SELECT key, value FROM app_meta ORDER BY key ASC")
            .map_err(|e| format!("导出应用元数据表失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| format!("读取应用元数据表失败：{e}"))?;
        for row in rows {
            let (key, value) = row.map_err(|e| format!("解析应用元数据行失败：{e}"))?;
            out.push_str(&format!(
                "INSERT INTO app_meta (key, value) VALUES ({}, {});\n",
                sql_quote(&key),
                sql_quote(&value)
            ));
        }
    }

    out.push_str("COMMIT;\n");
    out.push_str("PRAGMA foreign_keys = ON;\n");
    Ok(out)
}

fn split_sql_statements(sql: &str) -> Result<Vec<String>, String> {
    let mut stmts = Vec::new();
    let mut current = String::new();
    let mut chars = sql.chars().peekable();
    let mut in_single_quote = false;
    let mut in_double_quote = false;
    let mut in_line_comment = false;
    let mut in_block_comment = false;

    while let Some(ch) = chars.next() {
        if in_line_comment {
            if ch == '\n' {
                in_line_comment = false;
                current.push('\n');
            }
            continue;
        }
        if in_block_comment {
            if ch == '*' && chars.peek() == Some(&'/') {
                chars.next();
                in_block_comment = false;
                current.push(' ');
            }
            continue;
        }
        if in_single_quote {
            current.push(ch);
            if ch == '\'' {
                if chars.peek() == Some(&'\'') {
                    current.push(chars.next().unwrap());
                } else {
                    in_single_quote = false;
                }
            }
            continue;
        }
        if in_double_quote {
            current.push(ch);
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    current.push(chars.next().unwrap());
                } else {
                    in_double_quote = false;
                }
            }
            continue;
        }

        if ch == '-' && chars.peek() == Some(&'-') {
            chars.next();
            in_line_comment = true;
            continue;
        }
        if ch == '/' && chars.peek() == Some(&'*') {
            chars.next();
            in_block_comment = true;
            continue;
        }
        if ch == '\'' {
            in_single_quote = true;
            current.push(ch);
            continue;
        }
        if ch == '"' {
            in_double_quote = true;
            current.push(ch);
            continue;
        }
        if ch == ';' {
            let trimmed = current.trim();
            if !trimmed.is_empty() {
                stmts.push(trimmed.to_string());
            }
            current.clear();
            continue;
        }
        current.push(ch);
    }

    if in_single_quote || in_double_quote || in_block_comment {
        return Err("SQL 备份文件不完整：存在未闭合的引号或注释".to_string());
    }

    let tail = current.trim();
    if !tail.is_empty() {
        stmts.push(tail.to_string());
    }
    Ok(stmts)
}

/// 备份 SQL 中允许出现的表及其固定列清单（规范化：去空白、全大写）。
const BACKUP_TABLE_COLUMNS: [(&str, &str); 5] = [
    (
        "PUBLICATIONS",
        "ID,TITLE,SUBTITLE,REVISION,PUBLICATION_JSON,SETTINGS_JSON,INFO_JSON,CREATED_AT,UPDATED_AT",
    ),
    (
        "PERSON_PHOTOS",
        "ID,PUBLICATION_ID,PERSON_ID,MIME_TYPE,FILE_PATH,SHA256,CREATED_AT",
    ),
    (
        "GALLERY_PHOTOS",
        "ID,PUBLICATION_ID,TITLE,TAKEN_YEAR,TAKEN_DATE,LOCATION,STORY,MIME_TYPE,FILE_PATH,SHA256,CREATED_AT",
    ),
    (
        "GALLERY_PHOTO_TAGS",
        "ID,PHOTO_ID,PERSON_ID,PERSON_NAME,POS_X,POS_Y",
    ),
    ("APP_META", "KEY,VALUE"),
];

fn normalize_sql_fragment(stmt: &str) -> String {
    stmt.chars()
        .filter(|c| !c.is_whitespace())
        .collect::<String>()
        .to_ascii_uppercase()
}

/// 严格校验单条备份语句：只允许固定表的全量 DELETE 和固定列清单的 INSERT ... VALUES。
///
/// 备份文件是用户从磁盘挑选的，不能把其中任意 SQL 交给 SQLite 执行；
/// 任何白名单之外的语句（UPDATE/DROP/ATTACH/PRAGMA 等）都会被拒绝。
fn validate_backup_statement(stmt: &str) -> Result<(), String> {
    let compact = normalize_sql_fragment(stmt);
    if let Some(table) = compact.strip_prefix("DELETEFROM") {
        if BACKUP_TABLE_COLUMNS.iter().any(|(name, _)| *name == table) {
            return Ok(());
        }
        return Err(format!("SQL 备份包含对未知表的 DELETE 语句：{table}"));
    }
    if let Some(rest) = compact.strip_prefix("INSERTINTO") {
        for (table, columns) in BACKUP_TABLE_COLUMNS {
            let prefix = format!("{table}({columns})VALUES(");
            if let Some(values) = rest.strip_prefix(&prefix) {
                if !values.is_empty() && rest.ends_with(')') {
                    return Ok(());
                }
            }
        }
        return Err("SQL 备份包含不在白名单内的 INSERT 语句".to_string());
    }
    let snippet: String = stmt.chars().take(60).collect();
    Err(format!("SQL 备份包含不支持的语句：{snippet}"))
}

fn parse_backup_statements(sql: &str) -> Result<Vec<String>, String> {
    let trimmed = sql.trim_start_matches('\u{feff}').trim();
    if trimmed.is_empty() {
        return Err("SQL 文件内容为空".to_string());
    }

    let statements = split_sql_statements(trimmed)?;
    let mut executable_stmts = Vec::new();
    let mut saw_begin = false;
    let mut saw_commit = false;
    let mut has_dml = false;

    for stmt in statements {
        let compact_upper = normalize_sql_fragment(&stmt);
        if compact_upper == "PRAGMAFOREIGN_KEYS=OFF" || compact_upper == "PRAGMAFOREIGN_KEYS=ON" {
            continue;
        }
        let first_word = stmt
            .split_whitespace()
            .next()
            .unwrap_or("")
            .to_ascii_uppercase();
        match first_word.as_str() {
            "BEGIN" => {
                saw_begin = true;
                continue;
            }
            "COMMIT" | "END" => {
                saw_commit = true;
                continue;
            }
            "INSERT" | "DELETE" => {
                validate_backup_statement(&stmt)?;
                has_dml = true;
                executable_stmts.push(stmt);
            }
            _ => {
                let snippet: String = stmt.chars().take(60).collect();
                return Err(format!("SQL 备份包含不支持的语句：{snippet}"));
            }
        }
    }

    if saw_begin && !saw_commit {
        return Err("SQL 备份文件不完整：缺少 COMMIT 语句".to_string());
    }
    if !has_dml || executable_stmts.is_empty() {
        return Err("未识别到有效的归源 SQLite 备份语句".to_string());
    }
    Ok(executable_stmts)
}

fn execute_backup_statements(conn: &mut Connection, executable_stmts: &[String]) -> Result<(), String> {
    conn.execute_batch("PRAGMA foreign_keys = OFF;")
        .map_err(|e| format!("关闭外键检查失败：{e}"))?;

    let exec_result: Result<(), String> = (|| {
        let tx = conn
            .transaction()
            .map_err(|e| format!("开启还原事务失败：{e}"))?;
        for stmt in executable_stmts {
            tx.execute_batch(&format!("{stmt};"))
                .map_err(|e| format!("还原 SQL 失败：{e}"))?;
        }
        let fk_violation: Option<String> = tx
            .query_row("PRAGMA foreign_key_check", [], |r| r.get::<_, String>(0))
            .ok();
        if let Some(table) = fk_violation {
            return Err(format!("还原 SQL 失败：表 {table} 存在外键引用错误"));
        }
        tx.commit().map_err(|e| format!("提交还原事务失败：{e}"))?;
        Ok(())
    })();

    let fk_restore = conn.execute_batch("PRAGMA foreign_keys = ON;");
    exec_result?;
    fk_restore.map_err(|e| format!("恢复外键约束失败：{e}"))?;
    Ok(())
}

pub fn restore_sql_backup(conn: &mut Connection, sql: &str) -> Result<String, String> {
    let executable_stmts = parse_backup_statements(sql)?;
    execute_backup_statements(conn, &executable_stmts)?;

    let count: i64 = conn
        .query_row("SELECT COUNT(1) FROM publications", [], |r| r.get(0))
        .unwrap_or(0);
    Ok(format!(
        "数据库还原成功，当前共 {count} 部族谱（仅数据库，不含照片文件）"
    ))
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupBundle {
    pub format: String,
    pub version: u32,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub exported_at: String,
    #[serde(default)]
    pub schema_version: i64,
    pub sql: String,
    #[serde(default)]
    pub media: BTreeMap<String, String>,
}

/// 生成完整备份（数据库 SQL + 全部被引用的照片文件，内容寻址并校验 sha256）。
pub fn export_full_backup(conn: &Connection, media_dir: &Path) -> Result<String, String> {
    let sql = export_sql_backup(conn)?;

    let mut refs: BTreeMap<String, String> = BTreeMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT file_path, sha256 FROM person_photos
                 UNION
                 SELECT file_path, sha256 FROM gallery_photos
                 ORDER BY 1 ASC",
            )
            .map_err(|e| format!("读取照片索引失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| format!("查询照片索引失败：{e}"))?;
        for row in rows {
            let (file_path, sha256) = row.map_err(|e| format!("解析照片索引失败：{e}"))?;
            refs.insert(file_path, sha256);
        }
    }

    let mut media_files: BTreeMap<String, String> = BTreeMap::new();
    let mut errors: Vec<String> = Vec::new();
    for (file_path, sha256) in refs {
        match media::read_verified_base64(media_dir, &file_path, &sha256) {
            Ok(encoded) => {
                media_files.insert(file_path, encoded);
            }
            Err(err) => errors.push(err),
        }
    }
    if !errors.is_empty() {
        let preview = errors.iter().take(3).cloned().collect::<Vec<_>>().join("；");
        let suffix = if errors.len() > 3 {
            format!(" 等共 {} 处问题", errors.len())
        } else {
            String::new()
        };
        return Err(format!("无法生成完整备份：{preview}{suffix}"));
    }

    let bundle = BackupBundle {
        format: BACKUP_FORMAT.to_string(),
        version: BACKUP_VERSION,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        exported_at: Utc::now().to_rfc3339(),
        schema_version: CURRENT_SCHEMA_VERSION,
        sql,
        media: media_files,
    };
    serde_json::to_string(&bundle).map_err(|e| format!("序列化完整备份失败：{e}"))
}

/// 还原完整备份：先校验 SQL 与照片（含 sha256），全部通过后才写照片并事务化还原数据库。
pub fn restore_full_backup(
    conn: &mut Connection,
    media_dir: &Path,
    payload: &str,
) -> Result<String, String> {
    let trimmed = payload.trim_start_matches('\u{feff}').trim();
    if trimmed.is_empty() {
        return Err("备份文件内容为空".to_string());
    }
    if !trimmed.starts_with('{') {
        return Err("备份文件不是归源完整备份（应为 .gybackup JSON 文件）".to_string());
    }
    let bundle: BackupBundle =
        serde_json::from_str(trimmed).map_err(|e| format!("备份文件不是有效的归源完整备份：{e}"))?;
    if bundle.format != BACKUP_FORMAT {
        return Err(format!("无法识别的备份格式：{}", bundle.format));
    }
    if bundle.version != BACKUP_VERSION {
        return Err(format!(
            "不支持的备份版本：{}（当前程序支持版本 {BACKUP_VERSION}）",
            bundle.version
        ));
    }

    // 先完整校验数据库语句与全部照片内容，任何一项不合格都不写入。
    let executable_stmts = parse_backup_statements(&bundle.sql)?;
    let mut decoded: Vec<(String, Vec<u8>)> = Vec::with_capacity(bundle.media.len());
    for (name, encoded) in &bundle.media {
        decoded.push(media::decode_backup_media(name, encoded)?);
    }

    // 照片是内容寻址的：先落盘，即使随后数据库还原失败也只是多出未被引用的文件。
    for (name, bytes) in &decoded {
        media::write_media_bytes(media_dir, name, bytes)?;
    }

    execute_backup_statements(conn, &executable_stmts)?;

    let count: i64 = conn
        .query_row("SELECT COUNT(1) FROM publications", [], |r| r.get(0))
        .unwrap_or(0);
    if count > 0 && get_app_meta(conn, "starter_seeded")?.is_none() {
        set_app_meta(conn, "starter_seeded", "1")?;
    }

    Ok(format!(
        "完整备份还原成功：共 {count} 部族谱、{} 张照片",
        decoded.len()
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::tempdir;

    #[test]
    fn full_crud_gallery_tags_and_cascade_cleanup() {
        let dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let created = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "张氏家谱".to_string(),
                subtitle: "离线版".to_string(),
                publication: json!({
                    "title": "张氏家谱",
                    "subtitle": "离线版",
                    "focusFamilyId": "f1",
                    "people": { "p1": { "id": "p1", "name": "张大明", "gender": "male", "rowVersion": 1 } },
                    "families": { "f1": { "id": "f1", "adults": ["p1"], "children": [] } }
                }),
                settings: json!({ "paper": "A3" }),
                info: Some(json!({ "description": "测试家谱" })),
            },
        )
        .unwrap();
        assert_eq!(created.id, 1);

        let photo = upload_gallery_photo(
            &conn,
            dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: created.id,
                title: "春节全家福".to_string(),
                taken_year: Some(2026),
                taken_date: "2026-01".to_string(),
                location: "杭州".to_string(),
                story: "".to_string(),
                mime_type: "image/png".to_string(),
                data_url: "data:image/png;base64,iVBORw0KGgo=".to_string(),
            },
        )
        .unwrap();
        let tag = add_gallery_tag(
            &conn,
            AddGalleryTagPayload {
                pub_id: created.id,
                photo_id: photo.id,
                person_id: "p1".to_string(),
                person_name: "张大明".to_string(),
                pos_x: 0.5,
                pos_y: 0.4,
            },
        )
        .unwrap();
        assert_eq!(tag.person_name, "张大明");
        assert_eq!(list_gallery_photos(&conn, created.id).unwrap()[0].tags.len(), 1);

        delete_publication(&conn, dir.path(), created.id).unwrap();
        assert!(list_publications(&conn).unwrap().is_empty());
        assert!(list_gallery_photos(&conn, created.id).unwrap().is_empty());
    }

    #[test]
    fn exports_and_restores_sql_backup_round_trip() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        create_publication(
            &conn,
            CreatePublicationPayload {
                title: "王氏家谱".to_string(),
                subtitle: "备份测试".to_string(),
                publication: json!({
                    "title": "王氏家谱",
                    "subtitle": "备份测试",
                    "focusFamilyId": "f1",
                    "people": { "p1": { "id": "p1", "name": "王建国", "gender": "male" } },
                    "families": { "f1": { "id": "f1", "adults": ["p1"], "children": [] } }
                }),
                settings: json!({ "paper": "A3" }),
                info: None,
            },
        )
        .unwrap();

        let sql = export_sql_backup(&conn).unwrap();
        assert!(sql.contains("INSERT INTO publications"));
        assert!(sql.contains("王氏家谱"));

        conn.execute("DELETE FROM publications", []).unwrap();
        assert!(list_publications(&conn).unwrap().is_empty());

        let msg = restore_sql_backup(&mut conn, &sql).unwrap();
        assert!(msg.contains("1"));
        let restored = list_publications(&conn).unwrap();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].title, "王氏家谱");
    }

    #[test]
    fn sql_backup_round_trip_handles_special_chars_nulls_and_all_four_tables() {
        let dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let tricky_title = "陈氏'家族'\\宗谱\n第一卷";
        let tricky_subtitle = "含单引号'、反斜杠\\、换行\nCOMMIT;\nBEGIN TRANSACTION;";
        let pub1 = create_publication(
            &conn,
            CreatePublicationPayload {
                title: tricky_title.to_string(),
                subtitle: tricky_subtitle.to_string(),
                publication: json!({
                    "title": tricky_title,
                    "note": "line1\nline2\\path\\'quote'",
                    "people": { "p1": { "id": "p1", "name": "陈志强", "rowVersion": 2 } }
                }),
                settings: json!({ "paper": "A3", "font": "宋体\\常规" }),
                info: Some(json!({ "description": "祖籍'福建'\n支系\\说明" })),
            },
        )
        .unwrap();

        let pub2 = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "林氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({ "people": { "p2": { "id": "p2", "name": "林芳" } } }),
                settings: json!({ "paper": "A4" }),
                info: None,
            },
        )
        .unwrap();

        let png_url = "data:image/png;base64,iVBORw0KGgo=";
        let person_photo = upload_person_photo(
            &conn,
            dir.path(),
            UploadPersonPhotoPayload {
                publication_id: pub1.id,
                person_id: "p1".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();

        let gallery_with_year = upload_gallery_photo(
            &conn,
            dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: pub1.id,
                title: "老宅'合影'\\1998".to_string(),
                taken_year: Some(1998),
                taken_date: "1998-05-01".to_string(),
                location: "福州\\三坊七巷".to_string(),
                story: "第一行\n'第二行'\nCOMMIT;\n-- 假注释".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();

        let gallery_null_year = upload_gallery_photo(
            &conn,
            dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: pub2.id,
                title: "未注明年份老照片".to_string(),
                taken_year: None,
                taken_date: "".to_string(),
                location: "".to_string(),
                story: "".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();

        add_gallery_tag(
            &conn,
            AddGalleryTagPayload {
                pub_id: pub1.id,
                photo_id: gallery_with_year.id,
                person_id: "p1".to_string(),
                person_name: "陈志强'小名'".to_string(),
                pos_x: 0.325,
                pos_y: 0.675,
            },
        )
        .unwrap();

        let backup_sql = export_sql_backup(&conn).unwrap();
        let backup_with_bom = format!("\u{feff}{backup_sql}");

        // Restore into a brand-new database to verify complete fidelity across all 4 tables
        let mut target = Connection::open_in_memory().unwrap();
        init_schema(&target).unwrap();
        let msg = restore_sql_backup(&mut target, &backup_with_bom).unwrap();
        assert!(msg.contains("2"));

        let fk_enabled: i64 = target
            .query_row("PRAGMA foreign_keys", [], |r| r.get(0))
            .unwrap();
        assert_eq!(fk_enabled, 1);

        let pubs = list_publications(&target).unwrap();
        assert_eq!(pubs.len(), 2);
        let p1_sum = pubs.iter().find(|p| p.id == pub1.id).unwrap();
        assert_eq!(p1_sum.title, tricky_title);
        assert_eq!(p1_sum.subtitle, tricky_subtitle);
        assert_eq!(p1_sum.description, "祖籍'福建'\n支系\\说明");
        let p2_sum = pubs.iter().find(|p| p.id == pub2.id).unwrap();
        assert!(p2_sum.info.is_none());

        let loaded_p1 = load_publication(&target, pub1.id).unwrap();
        assert_eq!(
            loaded_p1.publication["note"].as_str().unwrap(),
            "line1\nline2\\path\\'quote'"
        );

        let restored_person_photo = get_person_photo(&target, dir.path(), person_photo.id).unwrap();
        assert_eq!(restored_person_photo.data_url, png_url);

        let g1 = list_gallery_photos(&target, pub1.id).unwrap();
        assert_eq!(g1.len(), 1);
        assert_eq!(g1[0].title, "老宅'合影'\\1998");
        assert_eq!(g1[0].taken_year, Some(1998));
        assert_eq!(g1[0].location, "福州\\三坊七巷");
        assert_eq!(g1[0].story, "第一行\n'第二行'\nCOMMIT;\n-- 假注释");
        assert_eq!(g1[0].tags.len(), 1);
        assert_eq!(g1[0].tags[0].person_name, "陈志强'小名'");
        assert!((g1[0].tags[0].pos_x - 0.325).abs() < 1e-9);
        assert!((g1[0].tags[0].pos_y - 0.675).abs() < 1e-9);

        let g2 = list_gallery_photos(&target, pub2.id).unwrap();
        assert_eq!(g2.len(), 1);
        assert_eq!(g2[0].id, gallery_null_year.id);
        assert_eq!(g2[0].taken_year, None);
    }

    #[test]
    fn corrupted_or_invalid_sql_restore_rolls_back_atomically_and_keeps_fk_on() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let existing = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "李氏家谱".to_string(),
                subtitle: "原始数据".to_string(),
                publication: json!({ "people": { "p1": { "id": "p1", "name": "李秀英" } } }),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();

        // Case 1: Corrupted SQL WITHOUT BEGIN TRANSACTION (must still roll back atomically!)
        let no_tx_corrupt = "DELETE FROM publications; INSERT INTO publications (id, title) VALUES (99, BROKEN_SYNTAX;";
        assert!(restore_sql_backup(&mut conn, no_tx_corrupt).is_err());

        // Case 2: Corrupted SQL WITH PRAGMA foreign_keys = OFF and BEGIN TRANSACTION
        let tx_corrupt = "PRAGMA foreign_keys = OFF;\nBEGIN TRANSACTION;\nDELETE FROM publications;\nINSERT INTO non_existent_table VALUES (1);\nCOMMIT;";
        assert!(restore_sql_backup(&mut conn, tx_corrupt).is_err());

        // Case 3: Truncated backup (BEGIN without COMMIT)
        let truncated = "PRAGMA foreign_keys = OFF;\nBEGIN TRANSACTION;\nDELETE FROM publications;";
        assert!(restore_sql_backup(&mut conn, truncated).is_err());

        // Case 4: Foreign key violation inside backup (orphan gallery_photo)
        let fk_broken = "PRAGMA foreign_keys = OFF;\nBEGIN TRANSACTION;\nDELETE FROM publications;\nINSERT INTO gallery_photos (id, publication_id, title, taken_year, taken_date, location, story, mime_type, file_path, sha256, created_at) VALUES (1, 9999, '孤儿照片', NULL, '', '', '', 'image/png', 'x.png', 'abc', '2026-01-01T00:00:00Z');\nCOMMIT;";
        assert!(restore_sql_backup(&mut conn, fk_broken).is_err());

        // Case 5: Empty & garbage text
        assert!(restore_sql_backup(&mut conn, "   ").is_err());
        assert!(restore_sql_backup(&mut conn, "-- just a comment").is_err());

        // Existing rows must be 100% intact and PRAGMA foreign_keys must still be ON
        let pubs = list_publications(&conn).unwrap();
        assert_eq!(pubs.len(), 1);
        assert_eq!(pubs[0].id, existing.id);
        assert_eq!(pubs[0].title, "李氏家谱");

        let fk_enabled: i64 = conn
            .query_row("PRAGMA foreign_keys", [], |r| r.get(0))
            .unwrap();
        assert_eq!(fk_enabled, 1);
    }

    #[test]
    fn media_deduplication_refcount_and_orphan_cleanup_safety() {
        let dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let pub1 = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "周氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({}),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();

        let png_url = "data:image/png;base64,iVBORw0KGgo=";
        let g1 = upload_gallery_photo(
            &conn,
            dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: pub1.id,
                title: "合影副本一".to_string(),
                taken_year: Some(2025),
                taken_date: "".to_string(),
                location: "".to_string(),
                story: "".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();
        let g2 = upload_gallery_photo(
            &conn,
            dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: pub1.id,
                title: "合影副本二".to_string(),
                taken_year: Some(2025),
                taken_date: "".to_string(),
                location: "".to_string(),
                story: "".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();

        // Only one deduplicated file should exist on disk
        let files_before: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .collect();
        assert_eq!(files_before.len(), 1);
        let shared_path = files_before[0].path();

        // Deleting one reference must NOT remove the disk file
        delete_gallery_photo(&conn, dir.path(), pub1.id, g1.id).unwrap();
        assert!(shared_path.exists());
        let img2 = get_gallery_photo_image(&conn, dir.path(), pub1.id, g2.id).unwrap();
        assert_eq!(img2.data_url, png_url);

        // Deleting the last reference MUST remove the disk file
        delete_gallery_photo(&conn, dir.path(), pub1.id, g2.id).unwrap();
        assert!(!shared_path.exists());

        // Failed DB insert (nonexistent publication_id) must NOT leave an orphan file on disk
        let err = upload_person_photo(
            &conn,
            dir.path(),
            UploadPersonPhotoPayload {
                publication_id: 99999,
                person_id: "p1".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        );
        assert!(err.is_err());
        let files_after_fail: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .collect();
        assert!(files_after_fail.is_empty());
    }

    #[test]
    fn person_photo_upload_retrieval_and_cascade_delete_on_publication_deletion() {
        let dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let pub1 = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "吴氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({}),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();
        let pub2 = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "郑氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({}),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();

        let png_url = "data:image/png;base64,iVBORw0KGgo=";
        let photo1 = upload_person_photo(
            &conn,
            dir.path(),
            UploadPersonPhotoPayload {
                publication_id: pub1.id,
                person_id: "p1".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();
        let photo2 = upload_person_photo(
            &conn,
            dir.path(),
            UploadPersonPhotoPayload {
                publication_id: pub2.id,
                person_id: "p2".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();

        let fetched = get_person_photo(&conn, dir.path(), photo1.id).unwrap();
        assert_eq!(fetched.mime_type, "image/png");
        assert_eq!(fetched.data_url, png_url);

        // Deleting pub1 cascades photo1 row, but keeps shared disk file because pub2 still references it
        delete_publication(&conn, dir.path(), pub1.id).unwrap();
        assert!(get_person_photo(&conn, dir.path(), photo1.id).is_err());
        assert_eq!(
            get_person_photo(&conn, dir.path(), photo2.id).unwrap().data_url,
            png_url
        );

        // Deleting pub2 cascades photo2 row AND deletes the now-unreferenced disk file
        delete_publication(&conn, dir.path(), pub2.id).unwrap();
        assert!(get_person_photo(&conn, dir.path(), photo2.id).is_err());
        let remaining_files: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .collect();
        assert!(remaining_files.is_empty());
    }

    #[test]
    fn serde_deserialization_resilience_for_omitted_and_null_optional_fields() {
        // CreatePublicationPayload: omitted optional fields
        let create_omitted: CreatePublicationPayload = serde_json::from_value(json!({
            "publication": {},
            "settings": {}
        }))
        .unwrap();
        assert_eq!(create_omitted.title, "");
        assert_eq!(create_omitted.subtitle, "");
        assert!(create_omitted.info.is_none());

        // CreatePublicationPayload: explicit nulls
        let create_nulls: CreatePublicationPayload = serde_json::from_value(json!({
            "title": null,
            "subtitle": null,
            "info": null,
            "publication": {},
            "settings": {}
        }))
        .unwrap();
        assert_eq!(create_nulls.title, "");
        assert_eq!(create_nulls.subtitle, "");
        assert!(create_nulls.info.is_none());

        // SavePublicationPayload: explicit nulls
        let save_nulls: SavePublicationPayload = serde_json::from_value(json!({
            "id": 1,
            "title": null,
            "subtitle": null,
            "info": null,
            "publication": {},
            "settings": {}
        }))
        .unwrap();
        assert_eq!(save_nulls.title, "");
        assert_eq!(save_nulls.subtitle, "");
        // 显式 null 表示清空 info；字段省略才是保留原值（None）。
        assert_eq!(save_nulls.info, Some(None));

        let save_omitted: SavePublicationPayload = serde_json::from_value(json!({
            "id": 1,
            "title": "t",
            "subtitle": "",
            "publication": {},
            "settings": {}
        }))
        .unwrap();
        assert_eq!(save_omitted.info, None);

        // UploadGalleryPhotoPayload: omitted optional fields
        let upload_omitted: UploadGalleryPhotoPayload = serde_json::from_value(json!({
            "pubId": 1,
            "dataUrl": "data:image/png;base64,iVBORw0KGgo="
        }))
        .unwrap();
        assert_eq!(upload_omitted.title, "");
        assert_eq!(upload_omitted.taken_year, None);
        assert_eq!(upload_omitted.taken_date, "");
        assert_eq!(upload_omitted.location, "");
        assert_eq!(upload_omitted.story, "");

        // UploadGalleryPhotoPayload: explicit nulls
        let upload_nulls: UploadGalleryPhotoPayload = serde_json::from_value(json!({
            "pubId": 1,
            "title": null,
            "takenYear": null,
            "takenDate": null,
            "location": null,
            "story": null,
            "mimeType": null,
            "dataUrl": "data:image/png;base64,iVBORw0KGgo="
        }))
        .unwrap();
        assert_eq!(upload_nulls.title, "");
        assert_eq!(upload_nulls.taken_year, None);
        assert_eq!(upload_nulls.taken_date, "");
        assert_eq!(upload_nulls.location, "");
        assert_eq!(upload_nulls.story, "");

        // UpdateGalleryPhotoPayload: omitted takenYear vs explicit null takenYear
        let dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        let created = create_publication(&conn, create_omitted).unwrap();
        let photo = upload_gallery_photo(
            &conn,
            dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: created.id,
                title: "旧照".to_string(),
                taken_year: Some(2008),
                taken_date: "2008-08".to_string(),
                location: "北京".to_string(),
                story: "故事".to_string(),
                mime_type: "image/png".to_string(),
                data_url: "data:image/png;base64,iVBORw0KGgo=".to_string(),
            },
        )
        .unwrap();

        // Omitting takenYear preserves 2008
        let upd_keep: UpdateGalleryPhotoPayload = serde_json::from_value(json!({
            "pubId": created.id,
            "photoId": photo.id,
            "location": "上海"
        }))
        .unwrap();
        let updated1 = update_gallery_photo(&conn, upd_keep).unwrap();
        assert_eq!(updated1.taken_year, Some(2008));
        assert_eq!(updated1.location, "上海");

        // Explicit null takenYear clears it to None
        let upd_clear: UpdateGalleryPhotoPayload = serde_json::from_value(json!({
            "pubId": created.id,
            "photoId": photo.id,
            "takenYear": null
        }))
        .unwrap();
        let updated2 = update_gallery_photo(&conn, upd_clear).unwrap();
        assert_eq!(updated2.taken_year, None);
    }

    fn save_payload_for(
        id: i64,
        title: &str,
        publication: Value,
        info: Option<Option<Value>>,
    ) -> SavePublicationPayload {
        SavePublicationPayload {
            id,
            title: title.to_string(),
            subtitle: String::new(),
            publication,
            settings: json!({}),
            info,
            expected_revision: None,
            expected_person_id: None,
            expected_person_version: None,
        }
    }

    #[test]
    fn schema_migration_from_legacy_v0_database_preserves_data() {
        let conn = Connection::open_in_memory().unwrap();
        // 模拟 0.1.0 旧库：4 张业务表存在、user_version 从未写入（为 0）、没有 app_meta。
        conn.execute_batch(
            "CREATE TABLE publications (
                 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '',
                 revision INTEGER NOT NULL DEFAULT 1, publication_json TEXT NOT NULL, settings_json TEXT NOT NULL,
                 info_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
             CREATE TABLE person_photos (
                 id INTEGER PRIMARY KEY AUTOINCREMENT, publication_id INTEGER NOT NULL, person_id TEXT NOT NULL,
                 mime_type TEXT NOT NULL, file_path TEXT NOT NULL, sha256 TEXT NOT NULL, created_at TEXT NOT NULL,
                 FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE);
             CREATE TABLE gallery_photos (
                 id INTEGER PRIMARY KEY AUTOINCREMENT, publication_id INTEGER NOT NULL, title TEXT NOT NULL,
                 taken_year INTEGER, taken_date TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '',
                 story TEXT NOT NULL DEFAULT '', mime_type TEXT NOT NULL, file_path TEXT NOT NULL,
                 sha256 TEXT NOT NULL, created_at TEXT NOT NULL,
                 FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE);
             CREATE TABLE gallery_photo_tags (
                 id INTEGER PRIMARY KEY AUTOINCREMENT, photo_id INTEGER NOT NULL, person_id TEXT NOT NULL,
                 person_name TEXT NOT NULL, pos_x REAL NOT NULL, pos_y REAL NOT NULL,
                 FOREIGN KEY (photo_id) REFERENCES gallery_photos(id) ON DELETE CASCADE);
             INSERT INTO publications (title, subtitle, revision, publication_json, settings_json, info_json, created_at, updated_at)
             VALUES ('旧库家谱', '', 3, '{\"title\":\"旧库家谱\",\"people\":{},\"families\":{}}', '{}', NULL, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');",
        )
        .unwrap();
        let before: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(before, 0);

        init_schema(&conn).unwrap();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, CURRENT_SCHEMA_VERSION);

        let loaded = load_publication(&conn, 1).unwrap();
        assert_eq!(loaded.revision, 3);
        assert_eq!(loaded.publication["title"], json!("旧库家谱"));

        // app_meta 已可用，重复迁移幂等。
        set_app_meta(&conn, "starter_seeded", "1").unwrap();
        assert_eq!(get_app_meta(&conn, "starter_seeded").unwrap(), Some("1".to_string()));
        init_schema(&conn).unwrap();
        let version_after: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version_after, CURRENT_SCHEMA_VERSION);
        assert_eq!(get_app_meta(&conn, "starter_seeded").unwrap(), Some("1".to_string()));
    }

    #[test]
    fn load_publication_reports_corrupted_json_instead_of_returning_null() {
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        conn.execute(
            "INSERT INTO publications (title, subtitle, revision, publication_json, settings_json, info_json, created_at, updated_at)
             VALUES ('坏库', '', 1, '{not-json', '{}', NULL, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
            [],
        )
        .unwrap();
        let err = load_publication(&conn, 1).unwrap_err();
        assert!(err.contains("已损坏"), "unexpected error: {err}");
    }

    fn version_fixture(version: Value) -> (Connection, i64) {
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        let id = create_publication(&conn, CreatePublicationPayload {
            title: "现谱名".into(), subtitle: "现副标题".into(), settings: json!({}), info: None,
            publication: json!({
                "title": "旧谱名", "subtitle": "旧副标题", "__deletedPersonVersions": {"child": 500},
                "people": {"a": {"id": "a", "name": "甲", "gender": "male", "rowVersion": version}}
            }),
        }).unwrap().id;
        (conn, id)
    }

    #[test]
    fn version_load_prefers_summary_for_family_only_save() {
        let (conn, id) = version_fixture(json!(1));
        let mut doc = load_publication(&conn, id).unwrap().publication;
        assert_eq!(doc["title"], "现谱名");
        assert_eq!(doc["subtitle"], "现副标题");
        assert!(doc.get("__deletedPersonVersions").is_none());
        doc["families"] = json!({"f2": {"adults":["a"], "children":[]}});
        let mut request = save_payload_for(id, doc["title"].as_str().unwrap(), doc.clone(), None);
        request.subtitle = doc["subtitle"].as_str().unwrap().into();
        request.expected_revision = Some(1);
        save_publication(&conn, request).unwrap();
        let summary = &list_publications(&conn).unwrap()[0];
        assert_eq!(summary.title, "现谱名");
        assert_eq!(summary.subtitle, "现副标题");
        assert_eq!(load_publication(&conn, id).unwrap().publication, doc);
    }

    #[test]
    fn version_survives_repeated_delete_restore_and_reopen() {
        let (mut conn, id) = version_fixture(json!(7));
        for old in [7, 8] {
            let mut before = load_publication(&conn, id).unwrap().publication;
            let delete = save_payload_for(id, "现谱名", json!({"people":{}}), None);
            save_publication(&conn, delete).unwrap();
            let sql = export_sql_backup(&conn).unwrap();
            conn = Connection::open_in_memory().unwrap();
            init_schema(&conn).unwrap();
            restore_sql_backup(&mut conn, &sql).unwrap();
            let deleted = load_publication(&conn, id).unwrap().publication;
            assert_eq!(deleted["people"], json!({}));
            assert!(deleted.get("__deletedPersonVersions").is_none());
            before["people"]["a"]["rowVersion"] = json!(999);
            before["__deletedPersonVersions"] = json!({"a": 0});
            let mut request = save_payload_for(id, "现谱名", before, None);
            let result = save_publication(&conn, request.clone()).unwrap();
            assert_eq!(result.person_versions["a"], old + 1);
            let after = load_publication(&conn, id).unwrap();
            assert_eq!(after.publication["people"]["a"]["rowVersion"], old + 1);
            assert!(after.publication.get("__deletedPersonVersions").is_none());
            request.expected_person_id = Some("a".into());
            request.expected_person_version = Some(old);
            assert_eq!(save_publication(&conn, request).unwrap_err().code, 409);
            assert_eq!(
                load_publication(&conn, id).unwrap().revision,
                after.revision
            );
        }
    }

    #[test]
    fn version_new_child_and_note_round_trip() {
        let (conn, id) = version_fixture(json!(1));
        let mut doc = load_publication(&conn, id).unwrap().publication;
        doc["people"]["child"] = json!({"name":"丙", "gender":"unknown", "rowVersion":999});
        let mut req = save_payload_for(id, "现谱名", doc, None);
        assert_eq!(
            save_publication(&conn, req.clone())
                .unwrap()
                .person_versions["child"],
            1
        );
        let note = "  小传\n原样保留  ";
        req.publication["people"]["child"]["note"] = json!(note);
        req.expected_person_id = Some("child".into());
        req.expected_person_version = Some(1);
        save_publication(&conn, req.clone()).unwrap();
        assert_eq!(save_publication(&conn, req).unwrap_err().code, 409);
        let after = load_publication(&conn, id).unwrap();
        assert_eq!(after.revision, 3);
        assert_eq!(after.publication["people"]["child"]["note"], note);
        assert_eq!(after.publication["people"]["child"]["rowVersion"], 2);
    }

    #[test]
    fn version_rejects_invalid_publication_or_profile() {
        let (conn, id) = version_fixture(json!(1));
        for doc in [
            json!({}),
            json!({"people":null}),
            json!({"people":[]}),
            json!({"people":{"a":{}}}),
            json!({"people":{"a":{"name":"甲"}}}),
            json!({"people":{"a":{"name":" ","gender":"male"}}}),
        ] {
            let mut req = save_payload_for(id, "现谱名", doc, None);
            assert!(save_publication(&conn, req.clone()).is_err());
            req.expected_person_id = Some("a".into());
            req.expected_person_version = Some(1);
            assert!(save_publication(&conn, req).is_err());
        }
        assert_eq!(load_publication(&conn, id).unwrap().revision, 1);
    }

    #[test]
    fn version_rejects_bad_or_overflowing_tokens() {
        for version in [
            json!("1"),
            json!(1.5),
            json!(-1),
            json!(9007199254740991_i64),
            json!(9007199254740992_i64),
        ] {
            let (conn, id) = version_fixture(version.clone());
            let mut doc = load_publication(&conn, id).unwrap().publication;
            doc["people"]["a"]["name"] = json!("改名");
            let mut req = save_payload_for(id, "现谱名", doc, None);
            assert!(save_publication(&conn, req.clone()).is_err());
            req.expected_person_id = Some("a".into());
            req.expected_person_version = Some(version.as_i64().unwrap_or(1));
            assert!(save_publication(&conn, req).is_err());
            assert_eq!(load_publication(&conn, id).unwrap().revision, 1);
        }
    }

    #[test]
    fn person_writes_merge_profiles_into_current_publication() {
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        let original = json!({
            "title": "新谱名", "subtitle": "副标题", "focusFamilyId": "f1",
            "people": {
                "a": {"id": "a", "name": "甲", "rowVersion": 1},
                "b": {"id": "b", "name": "乙", "dbId": 9, "primaryParentFamilyId": "f1",
                      "note": "旧", "rowVersion": 1, "extra": "保留"}
            },
            "families": {"f1": {"adults": ["a"], "children": ["b"]}}
        });
        let settings = json!({"cardWidth": 234});
        let id = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "新谱名".into(),
                subtitle: "副标题".into(),
                publication: original.clone(),
                settings: settings.clone(),
                info: Some(json!({"description": "简介"})),
            },
        )
        .unwrap()
        .id;
        let mut a = save_payload_for(id, "旧谱名", original.clone(), Some(None));
        a.expected_person_id = Some("a".into());
        a.expected_person_version = Some(1);
        let mut b = a.clone();
        b.expected_person_id = Some("b".into());
        a.publication["people"]["a"]["name"] = json!("甲改");
        b.publication["title"] = json!("旧谱名");
        b.publication["families"] = json!({});
        b.publication["people"]["b"] = json!({
            "id": "错", "name": "乙改", "isMountPoint": true, "rowVersion": 999
        });
        save_publication(&conn, a).unwrap();
        let saved = save_publication(&conn, b.clone()).unwrap();
        let loaded = load_publication(&conn, id).unwrap();
        let mut expected = original;
        expected["people"]["a"]["name"] = json!("甲改");
        expected["people"]["a"]["rowVersion"] = json!(2);
        expected["people"]["b"]["name"] = json!("乙改");
        expected["people"]["b"]["rowVersion"] = json!(2);
        expected["people"]["b"]
            .as_object_mut()
            .unwrap()
            .remove("note");
        assert_eq!(loaded.publication, expected);
        assert_eq!(loaded.settings, settings);
        assert_eq!(saved.person_versions["b"], 2);
        let summary = &list_publications(&conn).unwrap()[0];
        assert_eq!(summary.title, "新谱名");
        assert_eq!(summary.subtitle, "副标题");
        assert_eq!(summary.description, "简介");
        assert_eq!(save_publication(&conn, b).unwrap_err().code, 409);
        let after = load_publication(&conn, id).unwrap();
        assert_eq!(after.revision, 3);
        assert_eq!(after.publication, expected);
    }

    #[test]
    fn save_publication_optimistic_locks_and_info_preservation() {
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        let created = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "赵氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({
                    "title": "赵氏家谱",
                    "people": { "p1": { "id": "p1", "name": "赵一", "rowVersion": 1 } }
                }),
                settings: json!({}),
                info: Some(json!({ "description": "原始简介" })),
            },
        )
        .unwrap();

        // 期望版本过期 → 409，数据库不变。
        let mut stale = save_payload_for(created.id, "赵氏家谱", json!({ "people": {} }), None);
        stale.expected_revision = Some(0);
        let err = save_publication(&conn, stale).unwrap_err();
        assert_eq!(err.code, 409);
        assert_eq!(err.message, CONFLICT_REVISION_MESSAGE);
        let loaded = load_publication(&conn, created.id).unwrap();
        assert_eq!(loaded.revision, 1);
        assert_eq!(loaded.publication["people"]["p1"]["name"], json!("赵一"));

        // 正确版本 → 递增；省略 info 时保留原有 info。
        let mut ok = save_payload_for(
            created.id,
            "赵氏家谱",
            json!({ "title": "赵氏家谱", "people": { "p1": { "id": "p1", "name": "赵二", "rowVersion": 99 } } }),
            None,
        );
        ok.expected_revision = Some(1);
        let saved = save_publication(&conn, ok).unwrap();
        assert_eq!(saved.new_revision, 2);
        assert_eq!(saved.person_versions.get("p1"), Some(&2));
        let loaded = load_publication(&conn, created.id).unwrap();
        assert_eq!(loaded.revision, 2);
        assert_eq!(loaded.publication["people"]["p1"]["name"], json!("赵二"));
        let info: Option<String> = conn
            .query_row("SELECT info_json FROM publications WHERE id = ?1", params![created.id], |r| r.get(0))
            .unwrap();
        assert!(info.unwrap().contains("原始简介"));

        // 显式 null 清空 info。
        let mut clear = save_payload_for(
            created.id,
            "赵氏家谱",
            json!({ "title": "赵氏家谱", "people": { "p1": { "id": "p1", "name": "赵二", "rowVersion": 2 } } }),
            Some(None),
        );
        clear.expected_revision = Some(2);
        save_publication(&conn, clear).unwrap();
        let info: Option<String> = conn
            .query_row("SELECT info_json FROM publications WHERE id = ?1", params![created.id], |r| r.get(0))
            .unwrap();
        assert!(info.is_none());

        // 人物行级冲突 → 409，data 携带服务器最新人物快照。
        let mut person_stale = save_payload_for(
            created.id,
            "赵氏家谱",
            json!({ "people": { "p1": { "id": "p1", "name": "本地改写", "rowVersion": 2 } } }),
            None,
        );
        person_stale.expected_person_id = Some("p1".to_string());
        person_stale.expected_person_version = Some(9);
        let err = save_publication(&conn, person_stale).unwrap_err();
        assert_eq!(err.code, 409);
        assert_eq!(err.message, CONFLICT_PERSON_MESSAGE);
        let data = err.data.expect("person conflict payload");
        assert_eq!(data["personId"], json!("p1"));
        assert_eq!(data["personVersion"], json!(2));
        assert_eq!(data["person"]["name"], json!("赵二"));
        assert_eq!(data["person"]["rowVersion"], json!(2));

        // 人物版本匹配 → 成功。
        let mut person_ok = save_payload_for(
            created.id,
            "赵氏家谱",
            json!({ "people": { "p1": { "id": "p1", "name": "赵三", "rowVersion": 3 } } }),
            None,
        );
        person_ok.expected_person_id = Some("p1".to_string());
        person_ok.expected_person_version = Some(2);
        let saved = save_publication(&conn, person_ok).unwrap();
        assert_eq!(saved.new_revision, 4);
        let loaded = load_publication(&conn, created.id).unwrap();
        assert_eq!(loaded.publication["people"]["p1"]["name"], json!("赵三"));
    }

    #[test]
    fn full_backup_round_trip_restores_photos_and_metadata_on_new_device() {
        let src_dir = tempdir().unwrap();
        let mut src = Connection::open_in_memory().unwrap();
        init_schema(&src).unwrap();
        let pub1 = create_publication(
            &src,
            CreatePublicationPayload {
                title: "钱氏家谱".to_string(),
                subtitle: "完整备份".to_string(),
                publication: json!({
                    "title": "钱氏家谱",
                    "people": { "p1": { "id": "p1", "name": "钱学森", "rowVersion": 3 } }
                }),
                settings: json!({ "paper": "A3" }),
                info: Some(json!({ "description": "含照片" })),
            },
        )
        .unwrap();
        let png_url = "data:image/png;base64,iVBORw0KGgo=";
        let person_photo = upload_person_photo(
            &src,
            src_dir.path(),
            UploadPersonPhotoPayload {
                publication_id: pub1.id,
                person_id: "p1".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();
        let gallery_photo = upload_gallery_photo(
            &src,
            src_dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: pub1.id,
                title: "合影".to_string(),
                taken_year: Some(2020),
                taken_date: "".to_string(),
                location: "".to_string(),
                story: "".to_string(),
                mime_type: "image/png".to_string(),
                data_url: png_url.to_string(),
            },
        )
        .unwrap();
        add_gallery_tag(
            &src,
            AddGalleryTagPayload {
                pub_id: pub1.id,
                photo_id: gallery_photo.id,
                person_id: "p1".to_string(),
                person_name: "钱学森".to_string(),
                pos_x: 0.25,
                pos_y: 0.75,
            },
        )
        .unwrap();
        set_app_meta(&src, "starter_seeded", "1").unwrap();

        let payload = export_full_backup(&src, src_dir.path()).unwrap();
        let parsed: Value = serde_json::from_str(&payload).unwrap();
        assert_eq!(parsed["format"], json!(BACKUP_FORMAT));
        assert_eq!(parsed["version"], json!(BACKUP_VERSION));
        // 两张照片内容相同、内容寻址去重，媒体目录里只有一个文件。
        assert_eq!(parsed["media"].as_object().unwrap().len(), 1);

        // 还原到全新设备（全新数据库 + 空媒体目录）。
        let dst_dir = tempdir().unwrap();
        let mut dst = Connection::open_in_memory().unwrap();
        init_schema(&dst).unwrap();
        let msg = restore_full_backup(&mut dst, dst_dir.path(), &payload).unwrap();
        assert!(msg.contains("1 部族谱"));
        assert!(msg.contains("1 张照片"));

        let loaded = load_publication(&dst, pub1.id).unwrap();
        assert_eq!(loaded.revision, 1);
        assert_eq!(loaded.publication["people"]["p1"]["rowVersion"], json!(3));
        assert_eq!(
            get_person_photo(&dst, dst_dir.path(), person_photo.id).unwrap().data_url,
            png_url
        );
        let gallery = list_gallery_photos(&dst, pub1.id).unwrap();
        assert_eq!(gallery.len(), 1);
        assert_eq!(gallery[0].tags.len(), 1);
        assert_eq!(
            get_gallery_photo_image(&dst, dst_dir.path(), pub1.id, gallery_photo.id)
                .unwrap()
                .data_url,
            png_url
        );
        assert_eq!(get_app_meta(&dst, "starter_seeded").unwrap(), Some("1".to_string()));
    }

    #[test]
    fn full_backup_export_fails_when_referenced_photo_file_is_missing() {
        let dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        let created = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "孙氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({ "people": {} }),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();
        upload_gallery_photo(
            &conn,
            dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: created.id,
                title: "老照片".to_string(),
                taken_year: None,
                taken_date: "".to_string(),
                location: "".to_string(),
                story: "".to_string(),
                mime_type: "image/png".to_string(),
                data_url: "data:image/png;base64,iVBORw0KGgo=".to_string(),
            },
        )
        .unwrap();
        for entry in std::fs::read_dir(dir.path()).unwrap() {
            std::fs::remove_file(entry.unwrap().path()).unwrap();
        }
        let err = export_full_backup(&conn, dir.path()).unwrap_err();
        assert!(err.contains("缺少照片文件"), "unexpected error: {err}");
    }

    #[test]
    fn full_backup_restore_rejects_tampered_payload_without_touching_existing_data() {
        let src_dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        let created = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "周氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({ "people": {} }),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();
        upload_gallery_photo(
            &conn,
            src_dir.path(),
            UploadGalleryPhotoPayload {
                pub_id: created.id,
                title: "照片".to_string(),
                taken_year: None,
                taken_date: "".to_string(),
                location: "".to_string(),
                story: "".to_string(),
                mime_type: "image/png".to_string(),
                data_url: "data:image/png;base64,iVBORw0KGgo=".to_string(),
            },
        )
        .unwrap();
        let payload = export_full_backup(&conn, src_dir.path()).unwrap();
        let mut bundle: Value = serde_json::from_str(&payload).unwrap();
        let good_name = bundle["media"].as_object().unwrap().keys().next().unwrap().clone();

        let dst_dir = tempdir().unwrap();
        let mut dst = Connection::open_in_memory().unwrap();
        init_schema(&dst).unwrap();
        let existing = create_publication(
            &dst,
            CreatePublicationPayload {
                title: "现有族谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({ "people": {} }),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();

        // 1) 媒体文件名穿越
        let mut bad = bundle.clone();
        let b64 = bad["media"][&good_name].clone();
        bad["media"].as_object_mut().unwrap().remove(&good_name);
        bad["media"]["../evil.png"] = b64;
        assert!(restore_full_backup(&mut dst, dst_dir.path(), &bad.to_string()).is_err());

        // 2) 照片内容与文件名（sha256）不一致
        let mut bad = bundle.clone();
        let other_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        bad["media"][&good_name] = json!(other_b64);
        assert!(restore_full_backup(&mut dst, dst_dir.path(), &bad.to_string()).is_err());

        // 3) 格式/版本不匹配
        let mut bad = bundle.clone();
        bad["format"] = json!("other-format");
        assert!(restore_full_backup(&mut dst, dst_dir.path(), &bad.to_string()).is_err());
        let mut bad = bundle.clone();
        bad["version"] = json!(99);
        assert!(restore_full_backup(&mut dst, dst_dir.path(), &bad.to_string()).is_err());

        // 4) 备份 SQL 中夹带 UPDATE 语句
        let mut bad = bundle.clone();
        let sql = bad["sql"].as_str().unwrap().to_string();
        bad["sql"] = json!(format!(
            "{sql}\nUPDATE publications SET title = '被篡改';\n"
        ));
        let err = restore_full_backup(&mut dst, dst_dir.path(), &bad.to_string()).unwrap_err();
        assert!(err.contains("不支持的语句"), "unexpected error: {err}");

        // 目标设备原有数据丝毫未动。
        let pubs = list_publications(&dst).unwrap();
        assert_eq!(pubs.len(), 1);
        assert_eq!(pubs[0].id, existing.id);
        assert_eq!(pubs[0].title, "现有族谱");
        // 被拒绝的媒体文件没有落盘（文件名穿越/内容不符都在写盘前拦下）。
        assert!(std::fs::read_dir(dst_dir.path()).unwrap().next().is_none());
    }

    #[test]
    fn sql_restore_rejects_dangerous_statements_and_keeps_foreign_keys_on() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        let existing = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "吴氏家谱".to_string(),
                subtitle: "".to_string(),
                publication: json!({ "people": {} }),
                settings: json!({}),
                info: None,
            },
        )
        .unwrap();

        let dangerous = [
            "DELETE FROM publications; DROP TABLE publications;",
            "DELETE FROM publications; ATTACH DATABASE '/tmp/x.db' AS x;",
            "DELETE FROM publications; PRAGMA writable_schema = ON;",
            "DELETE FROM publications; UPDATE publications SET title = 'hacked';",
            "DELETE FROM publications; INSERT INTO evil VALUES (1);",
            "DELETE FROM publications WHERE id = 1;",
            "DELETE FROM publications; INSERT INTO publications (id, title) VALUES (1, 'x');",
        ];
        for sql in dangerous {
            assert!(restore_sql_backup(&mut conn, sql).is_err(), "should reject: {sql}");
        }

        let pubs = list_publications(&conn).unwrap();
        assert_eq!(pubs.len(), 1);
        assert_eq!(pubs[0].id, existing.id);
        assert_eq!(pubs[0].title, "吴氏家谱");
        let fk_enabled: i64 = conn.query_row("PRAGMA foreign_keys", [], |r| r.get(0)).unwrap();
        assert_eq!(fk_enabled, 1);
    }
}
