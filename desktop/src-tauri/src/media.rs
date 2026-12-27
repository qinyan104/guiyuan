use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_PHOTO_BYTES: usize = 10 * 1024 * 1024;

pub struct StoredMedia {
    pub relative_path: String,
    pub mime_type: String,
    pub sha256: String,
}

fn sniff_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 8 && bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("image/png");
    }
    if bytes.len() >= 3 && bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.len() >= 6 && (bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a")) {
        return Some("image/gif");
    }
    if bytes.len() >= 2 && bytes.starts_with(b"BM") {
        return Some("image/bmp");
    }
    None
}

fn extension_for_mime(mime: &str) -> Result<&'static str, String> {
    match mime.to_ascii_lowercase().as_str() {
        "image/png" => Ok("png"),
        "image/jpeg" | "image/jpg" | "image/pjpeg" => Ok("jpg"),
        "image/webp" => Ok("webp"),
        "image/gif" => Ok("gif"),
        "image/bmp" => Ok("bmp"),
        "image/avif" => Ok("avif"),
        other => Err(format!("不支持的图片格式：{other}")),
    }
}

fn decode_data_url(data_url: &str, fallback_mime: &str) -> Result<(String, Vec<u8>), String> {
    let (mime, b64) = if let Some(rest) = data_url.strip_prefix("data:") {
        let (meta, body) = rest
            .split_once(',')
            .ok_or_else(|| "无效的图片 Data URL".to_string())?;
        let mime = meta
            .split(';')
            .next()
            .filter(|s| !s.is_empty())
            .unwrap_or(fallback_mime);
        (mime.to_string(), body)
    } else {
        (fallback_mime.to_string(), data_url)
    };

    let compact: String = b64.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = STANDARD
        .decode(compact.as_bytes())
        .map_err(|_| "图片 Base64 解码失败".to_string())?;
    if bytes.is_empty() {
        return Err("图片内容不能为空".to_string());
    }
    if bytes.len() > MAX_PHOTO_BYTES {
        return Err("单张图片不能超过 10MB".to_string());
    }
    let resolved_mime = if extension_for_mime(&mime).is_ok() {
        mime
    } else if let Some(sniffed) = sniff_image_mime(&bytes) {
        sniffed.to_string()
    } else {
        mime
    };
    Ok((resolved_mime, bytes))
}

pub fn save_data_url(media_dir: &Path, data_url: &str, fallback_mime: &str) -> Result<StoredMedia, String> {
    let (mime, bytes) = decode_data_url(data_url, fallback_mime)?;
    let ext = extension_for_mime(&mime)?;
    let hash = format!("{:x}", Sha256::digest(&bytes));
    let filename = format!("{hash}.{ext}");
    fs::create_dir_all(media_dir).map_err(|e| format!("无法创建媒体目录：{e}"))?;
    let target: PathBuf = media_dir.join(&filename);
    if !target.exists() {
        fs::write(&target, &bytes).map_err(|e| format!("写入图片失败：{e}"))?;
    }
    Ok(StoredMedia {
        relative_path: filename,
        mime_type: mime,
        sha256: hash,
    })
}

pub fn load_as_data_url(media_dir: &Path, relative_path: &str, mime_type: &str) -> Result<String, String> {
    let path = media_dir.join(relative_path);
    let bytes = fs::read(&path).map_err(|e| format!("读取本地图片失败：{e}"))?;
    Ok(format!("data:{mime_type};base64,{}", STANDARD.encode(bytes)))
}

pub fn remove_media_file(media_dir: &Path, relative_path: &str) {
    let path = media_dir.join(relative_path);
    let _ = fs::remove_file(path);
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn saves_deduplicates_and_reloads_png() {
        let dir = tempdir().unwrap();
        let data_url = "data:image/png;base64,iVBORw0KGgo=";
        let first = save_data_url(dir.path(), data_url, "image/png").unwrap();
        let second = save_data_url(dir.path(), data_url, "image/png").unwrap();
        assert_eq!(first.sha256, second.sha256);
        assert_eq!(first.relative_path, second.relative_path);

        let reloaded = load_as_data_url(dir.path(), &first.relative_path, &first.mime_type).unwrap();
        assert_eq!(reloaded, data_url);
    }

    #[test]
    fn sniffs_png_when_mime_is_octet_stream_and_handles_multiline_base64() {
        let dir = tempdir().unwrap();
        let data_url = "data:application/octet-stream;base64,iVBORw0K\nGgo=";
        let stored = save_data_url(dir.path(), data_url, "application/octet-stream").unwrap();
        assert_eq!(stored.mime_type, "image/png");
        assert!(stored.relative_path.ends_with(".png"));
    }

    #[test]
    fn rejects_unsupported_mime() {
        let dir = tempdir().unwrap();
        let err = save_data_url(dir.path(), "data:image/svg+xml;base64,PHN2Zz4=", "image/svg+xml");
        assert!(err.is_err());
    }
}
