mod db;
mod media;

use db::{
    AddPhotoPayload, CreatePublicationPayload, LocalMediaPhoto, PublicationDocumentRecord,
    PublicationMetaSummary, SavePublicationPayload,
};
use rusqlite::Connection;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Manager, State};

struct AppState {
    conn: Mutex<Connection>,
    media_dir: PathBuf,
}

#[tauri::command]
fn list_publications(state: State<'_, AppState>) -> Result<Vec<PublicationMetaSummary>, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::list_publications(&conn)
}

#[tauri::command]
fn load_publication(id: String, state: State<'_, AppState>) -> Result<PublicationDocumentRecord, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::load_publication(&conn, &id)
}

#[tauri::command]
fn create_publication(
    payload: CreatePublicationPayload,
    state: State<'_, AppState>,
) -> Result<PublicationDocumentRecord, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::create_publication(&conn, payload)
}

#[tauri::command]
fn save_publication(
    payload: SavePublicationPayload,
    state: State<'_, AppState>,
) -> Result<PublicationDocumentRecord, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::save_publication(&conn, payload)
}

#[tauri::command]
fn delete_publication(id: String, state: State<'_, AppState>) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::delete_publication(&conn, &state.media_dir, &id)
}

#[tauri::command]
fn list_photos(
    publication_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<LocalMediaPhoto>, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::list_photos(&conn, &state.media_dir, &publication_id)
}

#[tauri::command]
fn add_photo(payload: AddPhotoPayload, state: State<'_, AppState>) -> Result<LocalMediaPhoto, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::add_photo(&conn, &state.media_dir, payload)
}

#[tauri::command]
fn delete_photo(
    publication_id: String,
    photo_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::delete_photo(&conn, &state.media_dir, &publication_id, &photo_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("无法获取应用数据目录：{e}"))?;
            fs::create_dir_all(&app_dir)?;
            let media_dir = app_dir.join("media");
            fs::create_dir_all(&media_dir)?;
            let db_path = app_dir.join("guiyuan.db");
            let conn = Connection::open(db_path)?;
            db::init_schema(&conn)?;
            app.manage(AppState {
                conn: Mutex::new(conn),
                media_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_publications,
            load_publication,
            create_publication,
            save_publication,
            delete_publication,
            list_photos,
            add_photo,
            delete_photo
        ])
        .run(tauri::generate_context!())
        .expect("error while running Guiyuan Desktop");
}
