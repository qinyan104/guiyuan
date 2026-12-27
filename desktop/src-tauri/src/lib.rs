mod db;
mod media;

use db::{
    AddGalleryTagPayload, CommandError, CreatePublicationPayload, CreatedIdResponse, FamilyPhotoItem,
    FamilyPhotoTagItem, MediaDataResponse, PublicationLoadResult, PublicationSummary,
    SavePublicationPayload, SavePublicationResponse, UpdateGalleryPhotoPayload,
    UploadGalleryPhotoPayload, UploadPersonPhotoPayload,
};
use rusqlite::Connection;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder};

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
) -> Result<SavePublicationResponse, CommandError> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| CommandError::internal("数据库锁异常"))?;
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

#[tauri::command]
fn export_full_backup(state: State<'_, AppState>) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::export_full_backup(&conn, &state.media_dir)
}

#[tauri::command]
fn restore_full_backup(payload: String, state: State<'_, AppState>) -> Result<String, String> {
    let mut conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::restore_full_backup(&mut conn, &state.media_dir, &payload)
}

#[tauri::command]
fn get_app_meta(key: String, state: State<'_, AppState>) -> Result<Option<String>, String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::get_app_meta(&conn, &key)
}

#[tauri::command]
fn set_app_meta(key: String, value: String, state: State<'_, AppState>) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "数据库锁异常".to_string())?;
    db::set_app_meta(&conn, &key, &value)
}

fn is_dir_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".write_probe_{}", std::process::id()));
    match fs::write(&probe, b"ok") {
        Ok(()) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn ensure_writable_dir(dir: &Path) -> bool {
    fs::create_dir_all(dir).is_ok() && is_dir_writable(dir)
}

/// 选择可写的数据根目录：默认系统应用数据目录；若受限（如沙箱终端拒绝写 AppData），
/// 回退到程序同级的 `guiyuan-data`，最后才尝试临时目录。
fn resolve_data_root(app: &tauri::App) -> Result<PathBuf, String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(dir) = app.path().app_data_dir() {
        candidates.push(dir);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join("guiyuan-data"));
        }
    }
    if let Ok(temp) = app.path().temp_dir() {
        candidates.push(temp.join("guiyuan-desktop-data"));
    }
    for candidate in &candidates {
        if ensure_writable_dir(candidate) {
            return Ok(candidate.clone());
        }
    }
    Err(format!(
        "没有可写的数据目录，已尝试：{}",
        candidates
            .iter()
            .map(|p| p.display().to_string())
            .collect::<Vec<_>>()
            .join("、")
    ))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // 先准备好可写的数据目录，再手动创建主窗口（窗口的 WebView2 数据目录也放在这里），
            // 避免 Tauri 默认在 LocalAppData 自动建目录失败时直接崩溃。
            let data_root = resolve_data_root(app)
                .map_err(|e| format!("无法准备应用数据目录：{e}"))?;
            let media_dir = data_root.join("media");
            fs::create_dir_all(&media_dir)
                .map_err(|e| format!("无法创建照片目录 {}：{e}", media_dir.display()))?;
            let webview_dir = data_root.join("webview");
            fs::create_dir_all(&webview_dir)
                .map_err(|e| format!("无法创建 WebView 数据目录 {}：{e}", webview_dir.display()))?;
            let db_path = data_root.join("guiyuan_v2.db");
            let conn = Connection::open(&db_path)
                .map_err(|e| format!("无法打开数据库 {}：{e}", db_path.display()))?;
            db::init_schema(&conn)
                .map_err(|e| format!("初始化数据库失败（{}）：{e}", db_path.display()))?;
            eprintln!("[guiyuan] 数据目录：{}", data_root.display());
            app.manage(AppState {
                conn: Mutex::new(conn),
                media_dir,
            });

            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("归源 · 桌面版")
                .inner_size(1360.0, 860.0)
                .min_inner_size(1024.0, 680.0)
                .resizable(true)
                .data_directory(webview_dir)
                .build()
                .map_err(|e| format!("创建主窗口失败：{e}"))?;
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
            restore_sql_backup,
            export_full_backup,
            restore_full_backup,
            get_app_meta,
            set_app_meta
        ])
        .run(tauri::generate_context!())
        .expect("error while running Guiyuan Desktop");
}
