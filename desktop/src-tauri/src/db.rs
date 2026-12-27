use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::Path;

use crate::media;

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
    #[serde(default)]
    pub info: Option<Value>,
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

pub fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA busy_timeout = 5000;
         PRAGMA foreign_keys = ON;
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
         CREATE INDEX IF NOT EXISTS idx_gallery_tags_photo ON gallery_photo_tags(photo_id);",
    )
    .map_err(|e| format!("初始化 SQLite 失败：{e}"))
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
    let mut stmt = conn
        .prepare(
            "SELECT id, revision, publication_json, settings_json
             FROM publications WHERE id = ?1",
        )
        .map_err(|e| format!("查询族谱失败：{e}"))?;

    stmt.query_row(params![id], |row| {
        let id: i64 = row.get(0)?;
        let revision: i64 = row.get(1)?;
        let pub_json: String = row.get(2)?;
        let settings_json: String = row.get(3)?;
        let publication: Value = serde_json::from_str(&pub_json).unwrap_or(Value::Null);
        let settings: Value = serde_json::from_str(&settings_json).unwrap_or(Value::Null);
        Ok(PublicationLoadResult {
            id,
            revision,
            publication,
            settings,
            access_role: "OWNER".to_string(),
        })
    })
    .map_err(|_| format!("未找到族谱 #{id}"))
}

pub fn create_publication(
    conn: &Connection,
    payload: CreatePublicationPayload,
) -> Result<CreatedIdResponse, String> {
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

pub fn save_publication(
    conn: &Connection,
    payload: SavePublicationPayload,
) -> Result<SavePublicationResponse, String> {
    let (existing_revision, existing_title): (i64, String) = conn
        .query_row(
            "SELECT revision, title FROM publications WHERE id = ?1",
            params![payload.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| format!("未找到族谱 #{}", payload.id))?;
    let next_revision = existing_revision + 1;
    let now = Utc::now().to_rfc3339();
    let title = if payload.title.trim().is_empty() {
        if existing_title.trim().is_empty() {
            "未命名族谱".to_string()
        } else {
            existing_title
        }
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
        "UPDATE publications
         SET title = ?2, subtitle = ?3, revision = ?4, publication_json = ?5, settings_json = ?6, info_json = ?7, updated_at = ?8
         WHERE id = ?1",
        params![
            payload.id,
            title,
            payload.subtitle,
            next_revision,
            pub_json,
            settings_json,
            info_json,
            now
        ],
    )
    .map_err(|e| format!("保存族谱失败：{e}"))?;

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
    out.push_str("-- Guiyuan Desktop SQLite Backup\n");
    out.push_str(&format!("-- Exported at {}\n\n", Utc::now().to_rfc3339()));
    out.push_str("PRAGMA foreign_keys = OFF;\n");
    out.push_str("BEGIN TRANSACTION;\n");
    out.push_str("DELETE FROM gallery_photo_tags;\n");
    out.push_str("DELETE FROM gallery_photos;\n");
    out.push_str("DELETE FROM person_photos;\n");
    out.push_str("DELETE FROM publications;\n\n");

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

pub fn restore_sql_backup(conn: &mut Connection, sql: &str) -> Result<String, String> {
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
        let compact_upper: String = stmt
            .chars()
            .filter(|c| !c.is_whitespace())
            .collect::<String>()
            .to_ascii_uppercase();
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
            "ROLLBACK" => {
                return Err("SQL 备份包含异常的 ROLLBACK 语句".to_string());
            }
            "INSERT" | "DELETE" => {
                has_dml = true;
                executable_stmts.push(stmt);
            }
            _ => {
                executable_stmts.push(stmt);
            }
        }
    }

    if saw_begin && !saw_commit {
        return Err("SQL 备份文件不完整：缺少 COMMIT 语句".to_string());
    }
    if !has_dml || executable_stmts.is_empty() {
        return Err("未识别到有效的归源 SQLite 备份语句".to_string());
    }

    conn.execute_batch("PRAGMA foreign_keys = OFF;")
        .map_err(|e| format!("关闭外键检查失败：{e}"))?;

    let exec_result: Result<(), String> = (|| {
        let tx = conn
            .transaction()
            .map_err(|e| format!("开启还原事务失败：{e}"))?;
        for stmt in &executable_stmts {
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

    let count: i64 = conn
        .query_row("SELECT COUNT(1) FROM publications", [], |r| r.get(0))
        .unwrap_or(0);
    Ok(format!("数据库还原成功，当前共 {count} 部族谱"))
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
        assert!(save_nulls.info.is_none());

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
}
