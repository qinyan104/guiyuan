mod db;
mod media;

use db::{
    AddGalleryTagPayload, CreatePublicationPayload, CreatedIdResponse, FamilyPhotoItem,
    FamilyPhotoTagItem, MediaDataResponse, PublicationLoadResult, PublicationSummary,
    SavePublicationPayload, SavePublicationResponse, UpdateGalleryPhotoPayload,
    UploadGalleryPhotoPayload, UploadPersonPhotoPayload,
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
fn list_publications(state: State<'_, AppState>) -> Result<Vec<PublicationSummary>, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::list_publications(&conn)
}

#[tauri::command]
fn load_publication(id: i64, state: State<'_, AppState>) -> Result<PublicationLoadResult, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::load_publication(&conn, id)
}

#[tauri::command]
fn create_publication(
    payload: CreatePublicationPayload,
    state: State<'_, AppState>,
) -> Result<CreatedIdResponse, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::create_publication(&conn, payload)
}

#[tauri::command]
fn save_publication(
    payload: SavePublicationPayload,
    state: State<'_, AppState>,
) -> Result<SavePublicationResponse, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::save_publication(&conn, payload)
}

#[tauri::command]
fn delete_publication(id: i64, state: State<'_, AppState>) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::delete_publication(&conn, &state.media_dir, id)
}

#[tauri::command]
fn upload_person_photo(
    payload: UploadPersonPhotoPayload,
    state: State<'_, AppState>,
) -> Result<CreatedIdResponse, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::upload_person_photo(&conn, &state.media_dir, payload)
}

#[tauri::command]
fn get_person_photo(photo_id: i64, state: State<'_, AppState>) -> Result<MediaDataResponse, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::get_person_photo(&conn, &state.media_dir, photo_id)
}

#[tauri::command]
fn list_gallery_photos(pub_id: i64, state: State<'_, AppState>) -> Result<Vec<FamilyPhotoItem>, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::list_gallery_photos(&conn, pub_id)
}

#[tauri::command]
fn upload_gallery_photo(
    payload: UploadGalleryPhotoPayload,
    state: State<'_, AppState>,
) -> Result<FamilyPhotoItem, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::upload_gallery_photo(&conn, &state.media_dir, payload)
}

#[tauri::command]
fn update_gallery_photo(
    payload: UpdateGalleryPhotoPayload,
    state: State<'_, AppState>,
) -> Result<FamilyPhotoItem, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::update_gallery_photo(&conn, payload)
}

#[tauri::command]
fn delete_gallery_photo(pub_id: i64, photo_id: i64, state: State<'_, AppState>) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::delete_gallery_photo(&conn, &state.media_dir, pub_id, photo_id)
}

#[tauri::command]
fn get_gallery_photo_image(
    pub_id: i64,
    photo_id: i64,
    state: State<'_, AppState>,
) -> Result<MediaDataResponse, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::get_gallery_photo_image(&conn, &state.media_dir, pub_id, photo_id)
}

#[tauri::command]
fn add_gallery_tag(
    payload: AddGalleryTagPayload,
    state: State<'_, AppState>,
) -> Result<FamilyPhotoTagItem, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::add_gallery_tag(&conn, payload)
}

#[tauri::command]
fn delete_gallery_tag(
    pub_id: i64,
    photo_id: i64,
    tag_id: i64,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::delete_gallery_tag(&conn, pub_id, photo_id, tag_id)
}

#[tauri::command]
fn export_sql_backup(state: State<'_, AppState>) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::export_sql_backup(&conn)
}

#[tauri::command]
fn restore_sql_backup(sql: String, state: State<'_, AppState>) -> Result<String, String> {
    let mut conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::restore_sql_backup(&mut conn, &sql)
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
            let db_path = app_dir.join("guiyuan_v2.db");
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
            upload_person_photo,
            get_person_photo,
            list_gallery_photos,
            upload_gallery_photo,
            update_gallery_photo,
            delete_gallery_photo,
            get_gallery_photo_image,
            add_gallery_tag,
            delete_gallery_tag,
            export_sql_backup,
            restore_sql_backup
        ])
        .run(tauri::generate_context!())
        .expect("error while running Guiyuan Desktop");
}
