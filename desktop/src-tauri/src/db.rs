use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use ulid::Ulid;

use crate::media;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicationMetaSummary {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub person_count: usize,
    pub revision: i64,
    pub created_at: String,
    pub updated_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub info: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicationDocumentRecord {
    pub id: String,
    pub revision: i64,
    pub created_at: String,
    pub updated_at: String,
    pub publication: Value,
    pub settings: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePublicationPayload {
    pub title: String,
    pub subtitle: String,
    pub publication: Value,
    pub settings: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavePublicationPayload {
    pub id: String,
    pub publication: Value,
    pub settings: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalMediaPhoto {
    pub id: String,
    pub publication_id: String,
    pub title: String,
    pub caption: String,
    pub taken_at: String,
    pub mime_type: String,
    pub data_url: String,
    pub person_ids: Vec<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddPhotoPayload {
    pub publication_id: String,
    pub title: String,
    pub caption: String,
    pub taken_at: String,
    pub mime_type: String,
    pub data_url: String,
    pub person_ids: Vec<String>,
}

pub fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS publications (
             id TEXT PRIMARY KEY,
             title TEXT NOT NULL,
             subtitle TEXT NOT NULL DEFAULT '',
             revision INTEGER NOT NULL DEFAULT 1,
             publication_json TEXT NOT NULL,
             settings_json TEXT NOT NULL,
             created_at TEXT NOT NULL,
             updated_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS photos (
             id TEXT PRIMARY KEY,
             publication_id TEXT NOT NULL,
             title TEXT NOT NULL,
             caption TEXT NOT NULL DEFAULT '',
             taken_at TEXT NOT NULL DEFAULT '',
             mime_type TEXT NOT NULL,
             file_path TEXT NOT NULL,
             sha256 TEXT NOT NULL,
             person_ids_json TEXT NOT NULL DEFAULT '[]',
             created_at TEXT NOT NULL,
             FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE
         );
         CREATE INDEX IF NOT EXISTS idx_photos_publication_id ON photos(publication_id);",
    )
    .map_err(|e| format!("初始化 SQLite 失败：{e}"))
}

fn count_people(publication: &Value) -> usize {
    publication
        .get("people")
        .and_then(Value::as_object)
        .map(|m| m.len())
        .unwrap_or(0)
}

pub fn list_publications(conn: &Connection) -> Result<Vec<PublicationMetaSummary>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, title, subtitle, revision, publication_json, created_at, updated_at
             FROM publications ORDER BY updated_at DESC",
        )
        .map_err(|e| format!("查询族谱列表失败：{e}"))?;

    let rows = stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let title: String = row.get(1)?;
            let subtitle: String = row.get(2)?;
            let revision: i64 = row.get(3)?;
            let pub_json: String = row.get(4)?;
            let created_at: String = row.get(5)?;
            let updated_at: String = row.get(6)?;
            let parsed: Value = serde_json::from_str(&pub_json).unwrap_or(Value::Null);
            let person_count = count_people(&parsed);
            let info = parsed.get("info").cloned();
            Ok(PublicationMetaSummary {
                id,
                title,
                subtitle,
                person_count,
                revision,
                created_at,
                updated_at,
                info,
            })
        })
        .map_err(|e| format!("读取族谱列表失败：{e}"))?;

    let mut result = Vec::new();
    for row in rows {
        result.push(row.map_err(|e| format!("解析族谱行失败：{e}"))?);
    }
    Ok(result)
}

pub fn load_publication(conn: &Connection, id: &str) -> Result<PublicationDocumentRecord, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, revision, publication_json, settings_json, created_at, updated_at
             FROM publications WHERE id = ?1",
        )
        .map_err(|e| format!("查询族谱失败：{e}"))?;

    stmt.query_row(params![id], |row| {
        let id: String = row.get(0)?;
        let revision: i64 = row.get(1)?;
        let pub_json: String = row.get(2)?;
        let settings_json: String = row.get(3)?;
        let created_at: String = row.get(4)?;
        let updated_at: String = row.get(5)?;
        let publication: Value = serde_json::from_str(&pub_json).unwrap_or(Value::Null);
        let settings: Value = serde_json::from_str(&settings_json).unwrap_or(Value::Null);
        Ok(PublicationDocumentRecord {
            id,
            revision,
            created_at,
            updated_at,
            publication,
            settings,
        })
    })
    .map_err(|_| format!("未找到族谱：{id}"))
}

pub fn create_publication(
    conn: &Connection,
    payload: CreatePublicationPayload,
) -> Result<PublicationDocumentRecord, String> {
    let id = format!("pub_{}", Ulid::new());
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

    conn.execute(
        "INSERT INTO publications (id, title, subtitle, revision, publication_json, settings_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6, ?7)",
        params![id, title, payload.subtitle, pub_json, settings_json, now, now],
    )
    .map_err(|e| format!("创建族谱失败：{e}"))?;

    Ok(PublicationDocumentRecord {
        id,
        revision: 1,
        created_at: now.clone(),
        updated_at: now,
        publication: payload.publication,
        settings: payload.settings,
    })
}

pub fn save_publication(
    conn: &Connection,
    payload: SavePublicationPayload,
) -> Result<PublicationDocumentRecord, String> {
    let existing = load_publication(conn, &payload.id)?;
    let next_revision = existing.revision + 1;
    let now = Utc::now().to_rfc3339();
    let title = payload
        .publication
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("未命名族谱")
        .to_string();
    let subtitle = payload
        .publication
        .get("subtitle")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let pub_json =
        serde_json::to_string(&payload.publication).map_err(|e| format!("序列化族谱失败：{e}"))?;
    let settings_json =
        serde_json::to_string(&payload.settings).map_err(|e| format!("序列化设置失败：{e}"))?;

    conn.execute(
        "UPDATE publications
         SET title = ?2, subtitle = ?3, revision = ?4, publication_json = ?5, settings_json = ?6, updated_at = ?7
         WHERE id = ?1",
        params![
            payload.id,
            title,
            subtitle,
            next_revision,
            pub_json,
            settings_json,
            now
        ],
    )
    .map_err(|e| format!("保存族谱失败：{e}"))?;

    Ok(PublicationDocumentRecord {
        id: payload.id,
        revision: next_revision,
        created_at: existing.created_at,
        updated_at: now,
        publication: payload.publication,
        settings: payload.settings,
    })
}

fn cleanup_unreferenced_file(conn: &Connection, media_dir: &Path, file_path: &str) {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM photos WHERE file_path = ?1",
            params![file_path],
            |row| row.get(0),
        )
        .unwrap_or(1);
    if count == 0 {
        media::remove_media_file(media_dir, file_path);
    }
}

pub fn delete_publication(conn: &Connection, media_dir: &Path, id: &str) -> Result<(), String> {
    let mut stmt = conn
        .prepare("SELECT file_path FROM photos WHERE publication_id = ?1")
        .map_err(|e| format!("查询照片失败：{e}"))?;
    let files: Vec<String> = stmt
        .query_map(params![id], |row| row.get(0))
        .map_err(|e| format!("读取照片路径失败：{e}"))?
        .filter_map(Result::ok)
        .collect();
    drop(stmt);

    conn.execute("DELETE FROM publications WHERE id = ?1", params![id])
        .map_err(|e| format!("删除族谱失败：{e}"))?;

    for file_path in files {
        cleanup_unreferenced_file(conn, media_dir, &file_path);
    }
    Ok(())
}

pub fn list_photos(
    conn: &Connection,
    media_dir: &Path,
    publication_id: &str,
) -> Result<Vec<LocalMediaPhoto>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, publication_id, title, caption, taken_at, mime_type, file_path, person_ids_json, created_at
             FROM photos WHERE publication_id = ?1 ORDER BY created_at DESC",
        )
        .map_err(|e| format!("查询相册失败：{e}"))?;

    let rows = stmt
        .query_map(params![publication_id], |row| {
            let id: String = row.get(0)?;
            let pub_id: String = row.get(1)?;
            let title: String = row.get(2)?;
            let caption: String = row.get(3)?;
            let taken_at: String = row.get(4)?;
            let mime_type: String = row.get(5)?;
            let file_path: String = row.get(6)?;
            let person_ids_json: String = row.get(7)?;
            let created_at: String = row.get(8)?;
            let person_ids: Vec<String> =
                serde_json::from_str(&person_ids_json).unwrap_or_default();
            Ok((
                id, pub_id, title, caption, taken_at, mime_type, file_path, person_ids, created_at,
            ))
        })
        .map_err(|e| format!("读取相册失败：{e}"))?;

    let mut result = Vec::new();
    for item in rows {
        let (id, pub_id, title, caption, taken_at, mime_type, file_path, person_ids, created_at) =
            item.map_err(|e| format!("解析照片记录失败：{e}"))?;
        let data_url =
            media::load_as_data_url(media_dir, &file_path, &mime_type).unwrap_or_default();
        result.push(LocalMediaPhoto {
            id,
            publication_id: pub_id,
            title,
            caption,
            taken_at,
            mime_type,
            data_url,
            person_ids,
            created_at,
        });
    }
    Ok(result)
}

pub fn add_photo(
    conn: &Connection,
    media_dir: &Path,
    payload: AddPhotoPayload,
) -> Result<LocalMediaPhoto, String> {
    let stored = media::save_data_url(media_dir, &payload.data_url, &payload.mime_type)?;
    let id = format!("pho_{}", Ulid::new());
    let now = Utc::now().to_rfc3339();
    let person_ids_json =
        serde_json::to_string(&payload.person_ids).map_err(|e| format!("序列化标签失败：{e}"))?;

    conn.execute(
        "INSERT INTO photos (id, publication_id, title, caption, taken_at, mime_type, file_path, sha256, person_ids_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            payload.publication_id,
            payload.title,
            payload.caption,
            payload.taken_at,
            stored.mime_type,
            stored.relative_path,
            stored.sha256,
            person_ids_json,
            now
        ],
    )
    .map_err(|e| format!("写入照片记录失败：{e}"))?;

    Ok(LocalMediaPhoto {
        id,
        publication_id: payload.publication_id,
        title: payload.title,
        caption: payload.caption,
        taken_at: payload.taken_at,
        mime_type: stored.mime_type,
        data_url: payload.data_url,
        person_ids: payload.person_ids,
        created_at: now,
    })
}

pub fn delete_photo(
    conn: &Connection,
    media_dir: &Path,
    publication_id: &str,
    photo_id: &str,
) -> Result<(), String> {
    let file_path: Option<String> = conn
        .query_row(
            "SELECT file_path FROM photos WHERE id = ?1 AND publication_id = ?2",
            params![photo_id, publication_id],
            |row| row.get(0),
        )
        .ok();

    conn.execute(
        "DELETE FROM photos WHERE id = ?1 AND publication_id = ?2",
        params![photo_id, publication_id],
    )
    .map_err(|e| format!("删除照片失败：{e}"))?;

    if let Some(fp) = file_path {
        cleanup_unreferenced_file(conn, media_dir, &fp);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::tempdir;

    #[test]
    fn full_crud_and_foreign_key_cascade_cleanup() {
        let dir = tempdir().unwrap();
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let created = create_publication(
            &conn,
            CreatePublicationPayload {
                title: "张氏家谱".to_string(),
                subtitle: "测试".to_string(),
                publication: json!({
                    "title": "张氏家谱",
                    "subtitle": "测试",
                    "focusFamilyId": "f1",
                    "people": { "p1": { "id": "p1", "name": "张大明", "gender": "male" } },
                    "families": { "f1": { "id": "f1", "adults": ["p1"], "children": [] } }
                }),
                settings: json!({ "paper": "A3" }),
            },
        )
        .unwrap();
        assert_eq!(created.revision, 1);

        let photo = add_photo(
            &conn,
            dir.path(),
            AddPhotoPayload {
                publication_id: created.id.clone(),
                title: "合影".to_string(),
                caption: "".to_string(),
                taken_at: "2026".to_string(),
                mime_type: "image/png".to_string(),
                data_url: "data:image/png;base64,iVBORw0KGgo=".to_string(),
                person_ids: vec!["p1".to_string()],
            },
        )
        .unwrap();
        assert_eq!(list_photos(&conn, dir.path(), &created.id).unwrap().len(), 1);
        assert!(photo.id.starts_with("pho_"));

        delete_publication(&conn, dir.path(), &created.id).unwrap();
        assert!(list_publications(&conn).unwrap().is_empty());
        assert!(list_photos(&conn, dir.path(), &created.id).unwrap().is_empty());
    }
}
