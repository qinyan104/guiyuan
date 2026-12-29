use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Component, Path, PathBuf};

const MAX_PHOTO_BYTES: usize = 10 * 1024 * 1024;
const MAX_BASE64_LEN: usize = MAX_PHOTO_BYTES.div_ceil(3) * 4;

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
    if bytes.len() >= 12
        && &bytes[4..8] == b"ftyp"
        && (&bytes[8..12] == b"avif" || &bytes[8..12] == b"avis" || &bytes[8..12] == b"mif1")
    {
        return Some("image/avif");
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

fn resolve_safe_media_path(media_dir: &Path, relative_path: &str) -> Result<PathBuf, String> {
    if relative_path.is_empty()
        || relative_path.contains('\0')
        || relative_path.contains('/')
        || relative_path.contains('\\')
    {
        return Err("非法的媒体文件路径".to_string());
    }
    let rel = Path::new(relative_path);
    let mut components = rel.components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => {}
        _ => return Err("非法的媒体文件路径".to_string()),
    }
    Ok(media_dir.join(rel))
}

fn decode_data_url(data_url: &str, fallback_mime: &str) -> Result<(String, Vec<u8>), String> {
    let (declared_mime, b64) = if let Some(rest) = data_url.strip_prefix("data:") {
        let (meta, body) = rest
            .split_once(',')
            .ok_or_else(|| "无效的图片 Data URL".to_string())?;
        let mime = meta
            .split(';')
            .next()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(fallback_mime.trim());
        (mime.to_string(), body)
    } else {
        (fallback_mime.trim().to_string(), data_url)
    };

    let mut compact = String::with_capacity(b64.len().min(MAX_BASE64_LEN + 4));
    for ch in b64.chars() {
        if !ch.is_whitespace() {
            if compact.len() >= MAX_BASE64_LEN {
                return Err("单张图片不能超过 10MB".to_string());
            }
            compact.push(ch);
        }
    }
    let bytes = STANDARD
        .decode(compact.as_bytes())
        .map_err(|_| "图片 Base64 解码失败".to_string())?;
    if bytes.is_empty() {
        return Err("图片内容不能为空".to_string());
    }
    if bytes.len() > MAX_PHOTO_BYTES {
        return Err("单张图片不能超过 10MB".to_string());
    }
    let resolved_mime = if let Some(sniffed) = sniff_image_mime(&bytes) {
        sniffed.to_string()
    } else {
        return Err(format!("图片内容损坏或格式不受支持：{declared_mime}"));
    };
    Ok((resolved_mime, bytes))
}

pub fn save_data_url(
    media_dir: &Path,
    data_url: &str,
    fallback_mime: &str,
) -> Result<StoredMedia, String> {
    let (mime, bytes) = decode_data_url(data_url, fallback_mime)?;
    let ext = extension_for_mime(&mime)?;
    let hash = format!("{:x}", Sha256::digest(&bytes));
    let filename = format!("{hash}.{ext}");
    fs::create_dir_all(media_dir).map_err(|e| format!("无法创建媒体目录：{e}"))?;
    let target: PathBuf = media_dir.join(&filename);
    if !target.exists() {
        let tmp_name = format!(".{filename}.{}.tmp", std::process::id());
        let tmp_path = media_dir.join(tmp_name);
        fs::write(&tmp_path, &bytes).map_err(|e| format!("写入图片失败：{e}"))?;
        if let Err(err) = fs::rename(&tmp_path, &target) {
            let _ = fs::remove_file(&tmp_path);
            if !target.exists() {
                return Err(format!("写入图片失败：{err}"));
            }
        }
    }
    Ok(StoredMedia {
        relative_path: filename,
        mime_type: mime,
        sha256: hash,
    })
}

pub fn load_as_data_url(
    media_dir: &Path,
    relative_path: &str,
    _mime_type: &str,
) -> Result<String, String> {
    let path = resolve_safe_media_path(media_dir, relative_path)?;
    let canon_dir = media_dir
        .canonicalize()
        .map_err(|_| "媒体目录不可用".to_string())?;
    let canon_file = path
        .canonicalize()
        .map_err(|_| "非法的媒体文件路径".to_string())?;
    if !canon_file.starts_with(&canon_dir) {
        return Err("非法的媒体文件路径".to_string());
    }
    let meta = fs::symlink_metadata(&path).map_err(|_| "非法的媒体文件路径".to_string())?;
    if !meta.file_type().is_file() {
        return Err("非法的媒体文件路径".to_string());
    }
    let bytes = fs::read(&canon_file).map_err(|e| format!("读取本地图片失败：{e}"))?;
    let detected_mime = sniff_image_mime(&bytes)
        .ok_or_else(|| "不支持或已损坏的图片文件".to_string())?;
    Ok(format!("data:{detected_mime};base64,{}", STANDARD.encode(bytes)))
}

/// 读取一张被数据库引用的媒体文件并校验 sha256，返回标准 base64 供完整备份使用。
pub fn read_verified_base64(
    media_dir: &Path,
    relative_path: &str,
    expected_sha256: &str,
) -> Result<String, String> {
    let path = resolve_safe_media_path(media_dir, relative_path)?;
    let meta = fs::symlink_metadata(&path)
        .map_err(|_| format!("缺少照片文件：{relative_path}"))?;
    if !meta.file_type().is_file() {
        return Err(format!("照片文件无效：{relative_path}"));
    }
    let bytes = fs::read(&path).map_err(|e| format!("读取照片文件失败（{relative_path}）：{e}"))?;
    let hash = format!("{:x}", Sha256::digest(&bytes));
    if !hash.eq_ignore_ascii_case(expected_sha256.trim()) {
        return Err(format!("照片文件校验失败（内容与记录不一致）：{relative_path}"));
    }
    Ok(STANDARD.encode(bytes))
}

/// 校验并解码备份中的一个媒体条目。文件名必须是应用生成的内容寻址名 `{sha256}.{ext}`。
pub fn decode_backup_media(filename: &str, base64_data: &str) -> Result<(String, Vec<u8>), String> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains('\0')
        || filename.starts_with('.')
    {
        return Err(format!("备份中的照片文件名非法：{filename}"));
    }
    let Some((stem, ext)) = filename.split_once('.') else {
        return Err(format!("备份中的照片文件名非法：{filename}"));
    };
    if ext.is_empty() || ext.contains('.') || stem.len() != 64 || !stem.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("备份中的照片文件名非法：{filename}"));
    }
    if base64_data.len() > MAX_BASE64_LEN + 4096 {
        return Err(format!("备份中的照片超过 10MB 限制：{filename}"));
    }
    let compact: String = base64_data.chars().filter(|c| !c.is_whitespace()).collect();
    if compact.is_empty() {
        return Err(format!("备份中的照片内容为空：{filename}"));
    }
    let bytes = STANDARD
        .decode(compact.as_bytes())
        .map_err(|_| format!("备份中的照片数据损坏：{filename}"))?;
    if bytes.is_empty() {
        return Err(format!("备份中的照片内容为空：{filename}"));
    }
    if bytes.len() > MAX_PHOTO_BYTES {
        return Err(format!("备份中的照片超过 10MB 限制：{filename}"));
    }
    let hash = format!("{:x}", Sha256::digest(&bytes));
    if !stem.eq_ignore_ascii_case(&hash) {
        return Err(format!("备份中的照片内容与文件名校验不一致：{filename}"));
    }
    let detected_mime = sniff_image_mime(&bytes)
        .ok_or_else(|| format!("备份中的文件不是受支持的图片格式：{filename}"))?;
    let expected_ext = extension_for_mime(detected_mime)?;
    let lower_ext = ext.to_ascii_lowercase();
    if lower_ext != expected_ext && !(expected_ext == "jpg" && lower_ext == "jpeg") {
        return Err(format!("备份中的照片扩展名与实际格式不一致：{filename}"));
    }
    Ok((filename.to_string(), bytes))
}

/// 将备份中的媒体字节写入媒体目录（内容寻址；已存在则跳过）。
pub fn write_media_bytes(media_dir: &Path, filename: &str, bytes: &[u8]) -> Result<(), String> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains('\0')
        || filename.starts_with('.')
    {
        return Err(format!("备份中的照片文件名非法：{filename}"));
    }
    fs::create_dir_all(media_dir).map_err(|e| format!("无法创建媒体目录：{e}"))?;
    let target = media_dir.join(filename);
    if target.exists() {
        return Ok(());
    }
    let tmp_name = format!(".{filename}.{}.restore.tmp", std::process::id());
    let tmp_path = media_dir.join(tmp_name);
    fs::write(&tmp_path, bytes).map_err(|e| format!("写入照片失败：{e}"))?;
    match fs::rename(&tmp_path, &target) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp_path);
            if target.exists() {
                Ok(())
            } else {
                Err(format!("写入照片失败：{err}"))
            }
        }
    }
}

pub fn remove_media_file(media_dir: &Path, relative_path: &str) {
    let Ok(path) = resolve_safe_media_path(media_dir, relative_path) else {
        return;
    };
    if let Ok(meta) = fs::symlink_metadata(&path) {
        if meta.file_type().is_file() {
            let _ = fs::remove_file(path);
        }
    }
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
    fn sniffs_all_supported_image_formats_and_overrides_spoofed_mime() {
        let dir = tempdir().unwrap();

        // JPEG magic bytes labeled as image/png -> sniffed as image/jpeg
        let jpeg_b64 = STANDARD.encode([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]);
        let stored_jpg = save_data_url(
            dir.path(),
            &format!("data:image/png;base64,{jpeg_b64}"),
            "image/png",
        )
        .unwrap();
        assert_eq!(stored_jpg.mime_type, "image/jpeg");
        assert!(stored_jpg.relative_path.ends_with(".jpg"));

        // WebP magic bytes
        let webp_b64 = STANDARD.encode(b"RIFF\x24\x00\x00\x00WEBP");
        let stored_webp = save_data_url(dir.path(), &webp_b64, "application/octet-stream").unwrap();
        assert_eq!(stored_webp.mime_type, "image/webp");
        assert!(stored_webp.relative_path.ends_with(".webp"));

        // GIF magic bytes
        let gif_b64 = STANDARD.encode(b"GIF89a\x01\x00");
        let stored_gif = save_data_url(dir.path(), &gif_b64, "").unwrap();
        assert_eq!(stored_gif.mime_type, "image/gif");

        // BMP magic bytes
        let bmp_b64 = STANDARD.encode(b"BM\x00\x00");
        let stored_bmp = save_data_url(dir.path(), &bmp_b64, "").unwrap();
        assert_eq!(stored_bmp.mime_type, "image/bmp");

        // AVIF magic bytes
        let avif_b64 = STANDARD.encode(b"\x00\x00\x00\x1cftypavif");
        let stored_avif = save_data_url(dir.path(), &avif_b64, "image/avif").unwrap();
        assert_eq!(stored_avif.mime_type, "image/avif");
        assert!(stored_avif.relative_path.ends_with(".avif"));
    }

    #[test]
    fn rejects_unsupported_mime_and_spoofed_non_image_payload() {
        let dir = tempdir().unwrap();
        let err = save_data_url(dir.path(), "data:image/svg+xml;base64,PHN2Zz4=", "image/svg+xml");
        assert!(err.is_err());

        // SVG/HTML masquerading as image/png must be rejected
        let spoofed = save_data_url(
            dir.path(),
            "data:image/png;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
            "image/png",
        );
        assert!(spoofed.is_err());
    }

    #[test]
    fn rejects_malformed_base64_empty_and_oversized_images() {
        let dir = tempdir().unwrap();

        // Malformed data URL without comma
        assert!(save_data_url(dir.path(), "data:image/png;base64", "image/png").is_err());

        // Malformed base64 characters
        assert!(save_data_url(dir.path(), "data:image/png;base64,!!!not-base64!!!", "image/png").is_err());

        // Empty payload
        assert!(save_data_url(dir.path(), "data:image/png;base64,", "image/png").is_err());

        // Oversized (> 10MB)
        let mut oversized = vec![0u8; MAX_PHOTO_BYTES + 1];
        oversized[..8].copy_from_slice(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        let oversized_b64 = STANDARD.encode(&oversized);
        let err = save_data_url(
            dir.path(),
            &format!("data:image/png;base64,{oversized_b64}"),
            "image/png",
        );
        assert!(err.is_err());
    }

    #[test]
    fn blocks_path_traversal_on_load_and_remove() {
        let root = tempdir().unwrap();
        let media_dir = root.path().join("media");
        fs::create_dir_all(&media_dir).unwrap();
        let outside_file = root.path().join("secret.txt");
        fs::write(&outside_file, b"top-secret").unwrap();

        let bad_paths = [
            "../secret.txt",
            "..\\secret.txt",
            "sub/file.png",
            "sub\\file.png",
            "",
            ".",
            "..",
            outside_file.to_str().unwrap(),
        ];

        for bad in bad_paths {
            assert!(
                load_as_data_url(&media_dir, bad, "image/png").is_err(),
                "load_as_data_url should reject {bad:?}"
            );
            remove_media_file(&media_dir, bad);
        }

        // Outside file must remain untouched
        assert!(outside_file.exists());
        assert_eq!(fs::read(&outside_file).unwrap(), b"top-secret");
    }
}
