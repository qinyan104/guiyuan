package com.genealogy.server.service;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ForbiddenException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.model.Photo;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.UploadedFileRepository;
import com.genealogy.server.util.UploadContentValidator;
import com.genealogy.server.storage.BinaryStorage;
import com.genealogy.server.storage.StorageTransactions;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.file.NoSuchFileException;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;
import java.util.Base64;
import java.util.Optional;
import java.util.Map;
import java.util.Set;
import java.util.LinkedHashSet;

@Service
public class PhotoService {

    private static final Logger log = LoggerFactory.getLogger(PhotoService.class);
    private static final long MAX_BASE64_PHOTO_BYTES = 10 * 1024 * 1024;
    private static final java.util.Set<String> ALLOWED_IMAGE_TYPES = java.util.Set.of(
            "image/jpeg", "image/png", "image/gif", "image/webp");

    private final PhotoRepository photoRepository;
    private final UploadedFileRepository uploadedFileRepository;
    private final PublicationAuthorizationService authorizationService;
    private final PublicationViewProjector viewProjector;
    private final BinaryStorage binaryStorage;
    private final TransactionTemplate migrationTransaction;

    public PhotoService(PhotoRepository photoRepository, UploadedFileRepository uploadedFileRepository,
                        PublicationAuthorizationService authorizationService, PublicationViewProjector viewProjector,
                        BinaryStorage binaryStorage, PlatformTransactionManager transactionManager) {
        this.photoRepository = photoRepository;
        this.uploadedFileRepository = uploadedFileRepository;
        this.authorizationService = authorizationService;
        this.viewProjector = viewProjector;
        this.binaryStorage = binaryStorage;
        this.migrationTransaction = new TransactionTemplate(transactionManager);
        this.migrationTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Validate client-supplied references before a write can clone private resources. */
    public void requireReadableAvatars(Map<String, Object> publication, UserSubject subject) {
        if (publication == null || !(publication.get("people") instanceof Map<?, ?> people)) return;
        Set<Long> photoIds = new LinkedHashSet<>();
        for (var entry : people.entrySet()) {
            // 与持久化共用同一判断：挂载人物不会写入，旧引用不应阻止本地保存。
            if (entry.getKey() instanceof String id && PublicationService.isFederatedId(id)) continue;
            Object value = entry.getValue();
            if (value instanceof Map<?, ?> person && person.get("avatarUrl") instanceof String url) {
                if (url.startsWith("/api/photos/")) photoIds.add(parsePhotoId(url));
                else requireReadableAvatar(url, subject);
            }
        }
        requireReadablePhotos(photoIds, subject);
    }

    public void requireReadableAvatars(com.genealogy.server.types.PublicationData publication, UserSubject subject) {
        if (publication != null) requireReadablePeople(publication.people(), subject);
    }

    public void requireReadablePeople(Map<String, com.genealogy.server.types.Person> people, UserSubject subject) {
        if (people == null) return;
        Set<Long> photoIds = new LinkedHashSet<>();
        for (var entry : people.entrySet()) {
            if (PublicationService.isFederatedId(entry.getKey())) continue;
            var person = entry.getValue();
            String url = person == null ? null : person.avatarUrl();
            if (url != null) {
                if (url.startsWith("/api/photos/")) photoIds.add(parsePhotoId(url));
                else requireReadableAvatar(url, subject);
            }
        }
        requireReadablePhotos(photoIds, subject);
    }

    public void requireReadableAvatar(String url, UserSubject subject) {
        if (url == null || url.isBlank()) return;
        if (url.startsWith("/api/photos/")) {
            requireReadablePhotos(Set.of(parsePhotoId(url)), subject);
        } else {
            String fileName = extractUploadFileName(url);
            if (fileName == null) return;
            var file = uploadedFileRepository.findByStorageKey(fileName)
                    .orElseThrow(() -> new ForbiddenException("无法验证旧照片的访问权限，请使用包含照片的备份"));
            if (file.getPublicationId() != null) {
                requireVisiblePhoto(subject, file.getPublicationId(), false);
            } else if (!subject.getUserId().equals(file.getOwnerUserId())) {
                throw new ForbiddenException("无权访问该照片");
            }
        }
    }

    private long parsePhotoId(String url) {
        try {
            return Long.parseLong(url.substring("/api/photos/".length()));
        } catch (NumberFormatException e) {
            throw new BadRequestException("照片引用格式无效");
        }
    }

    private void requireReadablePhotos(Set<Long> photoIds, UserSubject subject) {
        if (photoIds.isEmpty()) return;
        // 只批量读取归属元数据，避免每次保存逐张查库或加载照片 BLOB。
        var sources = photoRepository.findAccessMetadataByIdIn(photoIds);
        if (sources.size() != photoIds.size()) throw new NotFoundException("照片不存在");
        for (var source : sources) {
            requireVisiblePhoto(subject, source.getPublicationId(), source.getDeceased());
        }
    }

    private void requireVisiblePhoto(UserSubject subject, Long publicationId, Boolean deceased) {
        authorizationService.require(subject, publicationId, AccessPermission.READ_REDACTED);
        var access = authorizationService.getAccess(subject.getUserId(), publicationId);
        if (access.isPresent() && "VIEWER".equals(access.get().getRole())
                && !viewProjector.canExposePhoto(access.get().getRedactionProfile(), deceased)) {
            throw new ForbiddenException("无权访问该照片");
        }
    }

    /**
     * Handle avatar URL for a person: supports Base64 data URLs, /api/photos/ references,
     * and legacy /uploads/ paths. Returns the photo DB ID, or null if no avatar or on failure.
     */
    @Transactional
    public Long handlePersonAvatar(Long personDbId, String avatarUrl, boolean cloneReferencedPhotos) {
        if (avatarUrl == null) {
            return null;
        }
        if (avatarUrl.startsWith("data:image/")) {
            return handleBase64Avatar(personDbId, avatarUrl);
        } else if (avatarUrl.startsWith("/api/photos/")) {
            return handleApiPhotoUrl(personDbId, avatarUrl, cloneReferencedPhotos);
        } else if (isLegacyUploadAvatarUrl(avatarUrl)) {
            Photo importedPhoto = importLegacyUploadPhotoForPerson(avatarUrl, personDbId);
            return importedPhoto != null ? importedPhoto.getId() : null;
        }
        return null;
    }

    /** New uploads and copies always own independent immutable storage objects. */
    @Transactional
    public Photo storePhoto(Long personDbId, String mimeType, byte[] content) {
        Photo photo = new Photo();
        photo.setPersonDbId(personDbId);
        photo.setMimeType(mimeType);
        writeExternalContent(photo, content, false);
        try {
            return photoRepository.save(photo);
        } catch (RuntimeException e) {
            if (!StorageTransactions.hasTransaction()) {
                StorageTransactions.deleteQuietly(binaryStorage, photo.getStorageKey());
            }
            throw e;
        }
    }

    /** A stored key is authoritative; only legacy rows fall back to the BLOB. */
    public byte[] readPhotoData(Photo photo) {
        if (photo.getStorageKey() == null || photo.getStorageKey().isBlank()) {
            return photo.getData();
        }
        try {
            return binaryStorage.get(photo.getStorageKey());
        } catch (NoSuchFileException e) {
            throw new NotFoundException("照片不存在");
        } catch (IOException e) {
            throw new UncheckedIOException("无法读取照片存储对象", e);
        }
    }

    @Transactional
    public Photo clonePhotoForPerson(Long sourcePhotoId, Long personDbId) {
        return photoRepository.findById(sourcePhotoId)
                .map(sourcePhoto -> storePhoto(personDbId, sourcePhoto.getMimeType(), readPhotoData(sourcePhoto)))
                .orElseGet(() -> {
                    log.warn("Source photo {} was not found for person {}", sourcePhotoId, personDbId);
                    return null;
                });
    }

    /** 统计仍留在数据库 BLOB 中的照片数（待迁移）。 */
    @Transactional(readOnly = true)
    public long countLegacyBlobPhotos() {
        return photoRepository.countLegacyBlobPhotos();
    }

    /** 统计已外置到二进制存储的照片数。 */
    @Transactional(readOnly = true)
    public long countExternalStoragePhotos() {
        return photoRepository.countExternalStoragePhotos();
    }

    /**
     * Migrates at most batchSize committed rows. Call repeatedly until zero is returned.
     * IDs alone are batched; each BLOB is locked, verified and committed in its own transaction.
     */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public int migrateLegacyBlobPhotos(int batchSize) {
        if (batchSize <= 0) throw new IllegalArgumentException("batchSize 必须大于 0");
        var ids = photoRepository.findLegacyBlobPhotoIds(PageRequest.of(0, batchSize));
        int migrated = 0;
        for (Long id : ids) {
            Boolean changed = migrationTransaction.execute(status -> {
                Photo photo = photoRepository.findByIdForUpdate(id).orElse(null);
                if (photo == null || photo.getStorageKey() != null || photo.getData() == null) return false;
                writeExternalContent(photo, photo.getData(), true);
                photoRepository.saveAndFlush(photo);
                return true;
            });
            if (Boolean.TRUE.equals(changed)) migrated++;
        }
        return migrated;
    }

    private void writeExternalContent(Photo photo, byte[] content, boolean verify) {
        String checksum = sha256(content);
        String key = "photos/" + checksum.substring(0, 2) + "/" + checksum.substring(2, 4)
                + "/" + UUID.randomUUID() + ".bin";
        boolean written = false;
        try {
            StorageTransactions.put(binaryStorage, key, content);
            written = true;
            if (verify) {
                byte[] stored = binaryStorage.get(key);
                if (stored.length != content.length || !checksum.equals(sha256(stored))) {
                    throw new IOException("照片迁移校验失败，保留原始 BLOB");
                }
            }
            photo.setStorageKey(key);
            photo.setSha256(checksum);
            photo.setSizeBytes((long) content.length);
            photo.setData(null);
        } catch (IOException | RuntimeException e) {
            if (written && !StorageTransactions.hasTransaction()) StorageTransactions.deleteQuietly(binaryStorage, key);
            if (e instanceof IOException io) throw new UncheckedIOException("无法写入照片存储对象", io);
            throw (RuntimeException) e;
        }
    }

    private static String sha256(byte[] content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 不可用", e);
        }
    }

    private Long handleBase64Avatar(Long personDbId, String base64Url) {
        int commaIndex = base64Url.indexOf(",");
        if (commaIndex < 0) {
            throw new BadRequestException("头像 Base64 数据缺少内容分隔符");
        }

        String header = base64Url.substring(0, commaIndex);
        int mimeStart = header.indexOf(":");
        int mimeEnd = header.indexOf(";");
        if (mimeStart < 0 || mimeEnd <= mimeStart) {
            throw new BadRequestException("头像 Base64 数据缺少有效的 MIME 类型");
        }
        String mimeType = header.substring(mimeStart + 1, mimeEnd).toLowerCase(java.util.Locale.ROOT);
        if (!ALLOWED_IMAGE_TYPES.contains(mimeType)) {
            throw new BadRequestException("仅支持 JPG、PNG、GIF、WebP 格式的头像");
        }
        String base64Data = base64Url.substring(commaIndex + 1).replaceAll("\\s", "");

        byte[] dataBytes;
        try {
            dataBytes = Base64.getMimeDecoder().decode(base64Data);
        } catch (IllegalArgumentException e) {
            throw new BadRequestException("头像 Base64 数据无法解码", e);
        }

        if (dataBytes.length > MAX_BASE64_PHOTO_BYTES
                || !UploadContentValidator.hasExpectedSignature(dataBytes, mimeType)
                || !UploadContentValidator.hasValidImageDimensions(dataBytes, mimeType)) {
            throw new BadRequestException("头像内容无效或超出大小限制");
        }

        log.info("正在导入 Base64 头像 (personDbId: {}, mimeType: {}, size: {} bytes)", personDbId, mimeType, dataBytes.length);

        return storePhoto(personDbId, mimeType, dataBytes).getId();
    }

    private Long handleApiPhotoUrl(Long personDbId, String photoUrl, boolean cloneReferencedPhotos) {
        Long photoId;
        try {
            photoId = Long.parseLong(photoUrl.substring("/api/photos/".length()));
        } catch (NumberFormatException e) {
            log.warn("照片引用格式无效 (personDbId: {}, photoUrl: {})", personDbId, photoUrl);
            return null;
        }

        if (cloneReferencedPhotos) {
            Photo clonedPhoto = clonePhotoForPerson(photoId, personDbId);
            return clonedPhoto != null ? clonedPhoto.getId() : null;
        }

        Optional<Long> existingOwnerOpt = photoRepository.findPersonDbIdById(photoId);
        if (existingOwnerOpt.isEmpty()) {
            // Fallback for unit tests or nullable personDbId: check existence without loading BLOB if possible
            if (!photoRepository.existsById(photoId)) {
                log.warn("Source photo {} was not found for person {}", photoId, personDbId);
                return null;
            }
            photoRepository.updatePersonDbId(photoId, personDbId);
            return photoId;
        }
        Long existingOwner = existingOwnerOpt.get();
        if (!existingOwner.equals(personDbId)) {
            // 引用的是别人（或另一个族谱）的照片：克隆一份，避免把原照片改绑走导致对方丢图。
            Photo clonedPhoto = clonePhotoForPerson(photoId, personDbId);
            return clonedPhoto != null ? clonedPhoto.getId() : null;
        }

        return photoId;
    }

    private boolean isLegacyUploadAvatarUrl(String avatarUrl) {
        return extractUploadFileName(avatarUrl) != null;
    }

    private Photo importLegacyUploadPhotoForPerson(String avatarUrl, Long personDbId) {
        String fileName = extractUploadFileName(avatarUrl);
        if (fileName == null || fileName.isBlank()) {
            return null;
        }

        try {
            if (!binaryStorage.exists(fileName)) {
                log.warn("Uploads photo file was not found during import: {}", fileName);
                return null;
            }
            return storePhoto(personDbId, detectMimeType(fileName), binaryStorage.get(fileName));
        } catch (IOException e) {
            log.warn("Failed to import uploads photo (avatarUrl: {}): {}", avatarUrl, e.getMessage());
            return null;
        }
    }

    private String extractUploadFileName(String avatarUrl) {
        String path = avatarUrl;
        try {
            path = URI.create(avatarUrl).getPath();
        } catch (Exception ignored) {
        }

        if (path == null || path.isBlank()) {
            return null;
        }

        int uploadIndex = path.indexOf("/uploads/");
        if (uploadIndex < 0) {
            if (path.startsWith("uploads/")) {
                path = "/" + path;
                uploadIndex = 0;
            } else {
                return null;
            }
        }

        String remainder = path.substring(uploadIndex + "/uploads/".length());
        if (remainder.isBlank()) {
            return null;
        }
        return Paths.get(remainder).getFileName().toString();
    }

    @Transactional
    public void deletePhoto(Photo photo) {
        deletePhotoForPerson(photo.getId(), photo.getPersonDbId());
    }

    @Transactional
    public void deletePhotoForPerson(Long photoId, Long personDbId) {
        // Read fresh metadata under the same row lock as migration, even if a caller holds a stale entity.
        photoRepository.findStorageReferenceByIdForUpdate(photoId)
                .filter(reference -> java.util.Objects.equals(personDbId, reference.getPersonDbId()))
                .ifPresent(reference -> {
                    photoRepository.deleteById(photoId);
                    StorageTransactions.deleteAfterCommit(binaryStorage, reference.getStorageKey());
                });
    }

    @Transactional
    public void deletePhotosForPersons(java.util.Collection<Long> personDbIds) {
        if (personDbIds == null || personDbIds.isEmpty()) return;
        var references = photoRepository.findStorageReferencesByPersonDbIds(personDbIds);
        photoRepository.deleteByPersonDbIdIn(personDbIds);
        references.forEach(reference -> StorageTransactions.deleteAfterCommit(binaryStorage, reference.getStorageKey()));
    }

    @Transactional
    public void deletePhotosForPublication(Long publicationId) {
        var references = photoRepository.findStorageReferencesByPublicationId(publicationId);
        photoRepository.deleteByPublicationId(publicationId);
        references.forEach(reference -> StorageTransactions.deleteAfterCommit(binaryStorage, reference.getStorageKey()));
    }

    @Transactional
    public void deletePhotosForUser(Long userId) {
        var references = photoRepository.findStorageReferencesByOwnerUserId(userId);
        photoRepository.deleteByOwnerUserId(userId);
        references.forEach(reference -> StorageTransactions.deleteAfterCommit(binaryStorage, reference.getStorageKey()));
    }

    /** 若用户头像指向本地 avatars/ 目录，在事务提交后安全清理磁盘文件。 */
    public void deleteAvatarUrlIfLocal(String avatarUrl) {
        if (avatarUrl == null || !avatarUrl.startsWith("/api/photos/avatars/")) {
            return;
        }
        String fileName = avatarUrl.substring("/api/photos/avatars/".length());
        if (fileName.isBlank() || fileName.contains("/") || fileName.contains("\\") || fileName.contains("..")) {
            return;
        }
        StorageTransactions.deleteAfterCommit(binaryStorage, "avatars/" + fileName);
    }

    private String detectMimeType(String fileName) {
        String lowerName = fileName.toLowerCase();
        if (lowerName.endsWith(".png")) {
            return "image/png";
        }
        if (lowerName.endsWith(".gif")) {
            return "image/gif";
        }
        if (lowerName.endsWith(".webp")) {
            return "image/webp";
        }
        return "image/jpeg";
    }
}
