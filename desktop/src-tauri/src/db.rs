use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;

use crate::media;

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
    #[serde(default)]
    pub title: String,
    #[serde(default)]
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
    #[serde(default)]
    pub title: String,
    #[serde(default)]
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
    pub title: String,
    pub taken_year: Option<i64>,
    pub taken_date: String,
    pub location: String,
    pub story: String,
    pub mime_type: String,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateGalleryPhotoPayload {
    pub pub_id: i64,
    pub photo_id: i64,
    pub title: Option<String>,
    pub taken_year: Option<i64>,
    pub taken_date: Option<String>,
    pub location: Option<String>,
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
    let existing = load_publication(conn, payload.id)?;
    let next_revision = existing.revision + 1;
    let now = Utc::now().to_rfc3339();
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
            payload.title,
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
    let mut files = Vec::new();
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
    conn.execute(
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
    )
    .map_err(|e| format!("保存人物照片失败：{e}"))?;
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
    conn.execute(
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
    )
    .map_err(|e| format!("保存相册照片失败：{e}"))?;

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
    let taken_year = payload.taken_year.or(existing.taken_year);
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
            out.push_str(&format!(
                "INSERT INTO gallery_photo_tags (id, photo_id, person_id, person_name, pos_x, pos_y) VALUES ({id}, {photo_id}, {}, {}, {pos_x}, {pos_y});\n",
                sql_quote(&person_id),
                sql_quote(&person_name)
            ));
        }
    }

    out.push_str("COMMIT;\n");
    out.push_str("PRAGMA foreign_keys = ON;\n");
    Ok(out)
}

pub fn restore_sql_backup(conn: &mut Connection, sql: &str) -> Result<String, String> {
    let trimmed = sql.trim_start_matches('\u{feff}').trim();
    if trimmed.is_empty() {
        return Err("SQL 文件内容为空".to_string());
    }
    if !trimmed.contains("INSERT INTO") && !trimmed.contains("DELETE FROM") {
        return Err("未识别到有效的归源 SQLite 备份语句".to_string());
    }
    // Execute batch; rollback if an open transaction failed mid-way.
    let result = conn.execute_batch(trimmed);
    if let Err(err) = result {
        let _ = conn.execute_batch("ROLLBACK; PRAGMA foreign_keys = ON;");
        return Err(format!("还原 SQL 失败：{err}"));
    }
    let _ = conn.execute_batch("PRAGMA foreign_keys = ON;");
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
}
