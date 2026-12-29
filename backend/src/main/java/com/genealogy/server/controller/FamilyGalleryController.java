package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.dto.FamilyPhotoTagRequest;
import com.genealogy.server.dto.UpdateFamilyPhotoRequest;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.FamilyPhoto;
import com.genealogy.server.model.FamilyPhotoTag;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.repository.FamilyPhotoRepository;
import com.genealogy.server.repository.FamilyPhotoTagRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationViewProjector;
import com.genealogy.server.storage.BinaryStorage;
import com.genealogy.server.storage.StorageTransactions;
import com.genealogy.server.util.UploadContentValidator;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

@RestController
@Validated
@RequestMapping("/api/publications/{pubId}/gallery")
@Tag(name = "家族相册", description = "独立家族影像档案与人物点位标注")
public class FamilyGalleryController {

    private static final Set<String> ALLOWED_IMAGE_TYPES = Set.of(
            "image/jpeg", "image/png", "image/gif", "image/webp"
    );

    private final FamilyPhotoRepository photoRepository;
    private final FamilyPhotoTagRepository tagRepository;
    private final CurrentUserResolver currentUserResolver;
    private final PublicationAuthorizationService authorizationService;
    private final BinaryStorage binaryStorage;
    private final PersonRepository personRepository;
    private final PublicationViewProjector viewProjector;
    private final long maxPhotoSizeBytes;

    public FamilyGalleryController(
            FamilyPhotoRepository photoRepository,
            FamilyPhotoTagRepository tagRepository,
            CurrentUserResolver currentUserResolver,
            PublicationAuthorizationService authorizationService,
            BinaryStorage binaryStorage,
            PersonRepository personRepository,
            PublicationViewProjector viewProjector,
            @Value("${app.photo.max-file-size-bytes:10485760}") long maxPhotoSizeBytes) {
        this.photoRepository = photoRepository;
        this.tagRepository = tagRepository;
        this.currentUserResolver = currentUserResolver;
        this.authorizationService = authorizationService;
        this.binaryStorage = binaryStorage;
        this.personRepository = personRepository;
        this.viewProjector = viewProjector;
        this.maxPhotoSizeBytes = maxPhotoSizeBytes;
    }

    @Operation(summary = "获取家族相册列表")
    @GetMapping
    public ApiResponse<List<Map<String, Object>>> list(
            @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.READ_REDACTED);

        Optional<PublicationAccess> access = viewerAccess(subject, pubId);
        List<FamilyPhoto> photos = photoRepository.findByPublicationIdOrderByTakenYearDescCreatedAtDesc(pubId);
        if (photos.isEmpty()) {
            return ApiResponse.success(List.of());
        }

        List<Long> photoIds = photos.stream().map(FamilyPhoto::getId).toList();
        Map<Long, List<FamilyPhotoTag>> tagsByPhoto = tagRepository.findByPhotoIdInOrderByIdAsc(photoIds)
                .stream()
                .collect(Collectors.groupingBy(FamilyPhotoTag::getPhotoId));

        Map<String, Person> personMap = access.isPresent()
                ? personRepository.findByPublicationId(pubId).stream()
                        .collect(Collectors.toMap(Person::getPersonId, p -> p, (a, b) -> a))
                : Map.of();

        List<Map<String, Object>> result = photos.stream()
                .filter(photo -> canExposeGalleryPhoto(pubId, tagsByPhoto.getOrDefault(photo.getId(), List.of()), access, personMap))
                .map(photo -> toDto(photo, tagsByPhoto.getOrDefault(photo.getId(), List.of()), access))
                .toList();
        return ApiResponse.success(result);
    }

    @Operation(summary = "上传家族相册照片")
    @PostMapping
    @Transactional(rollbackFor = IOException.class)
    public ApiResponse<Map<String, Object>> upload(
            @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "title", required = false) String title,
            @RequestParam(value = "takenYear", required = false) Integer takenYear,
            @RequestParam(value = "takenDate", required = false) String takenDate,
            @RequestParam(value = "location", required = false) String location,
            @RequestParam(value = "story", required = false) String story,
            HttpServletRequest request) throws IOException {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.EDIT);
        String username = currentUserResolver.requireUser(request).getUsername();

        if (file == null || file.isEmpty()) {
            throw new BadRequestException("请选择要上传的图片文件");
        }
        if (file.getSize() > maxPhotoSizeBytes) {
            throw new BadRequestException("图片大小不能超过 " + Math.max(1, maxPhotoSizeBytes / (1024 * 1024)) + "MB");
        }

        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_IMAGE_TYPES.contains(contentType)) {
            throw new BadRequestException("仅支持 JPG、PNG、GIF、WebP 格式的图片");
        }

        byte[] content = file.getBytes();
        if (!UploadContentValidator.hasExpectedSignature(content, contentType)) {
            throw new BadRequestException("文件内容与声明的图片格式不一致");
        }
        if (!UploadContentValidator.hasValidImageDimensions(content, contentType)) {
            throw new BadRequestException("图片内容无效或尺寸超出限制");
        }

        if (takenYear != null && (takenYear < 1 || takenYear > 2100)) {
            throw new BadRequestException("拍摄年份无效");
        }

        String ext = switch (contentType) {
            case "image/png" -> ".png";
            case "image/gif" -> ".gif";
            case "image/webp" -> ".webp";
            default -> ".jpg";
        };
        String storageKey = "gallery/" + pubId + "/" + UUID.randomUUID() + ext;
        StorageTransactions.put(binaryStorage, storageKey, content);

        FamilyPhoto photo = new FamilyPhoto();
        photo.setPublicationId(pubId);
        photo.setStorageKey(storageKey);
        photo.setMimeType(contentType);
        photo.setTitle(trimToNull(title, 160));
        photo.setTakenYear(takenYear);
        photo.setTakenDate(trimToNull(takenDate, 64));
        photo.setLocation(trimToNull(location, 160));
        photo.setStory(trimToNull(story, 4000));
        photo.setUploadedBy(username);

        FamilyPhoto saved = photoRepository.save(photo);
        return ApiResponse.success("照片已上传", toDto(saved, List.of(), Optional.empty()));
    }

    @Operation(summary = "读取家族相册照片原图")
    @GetMapping("/{photoId}/image")
    public ResponseEntity<byte[]> getImage(
            @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            @PathVariable @Positive(message = "照片 ID 必须为正数") Long photoId,
            HttpServletRequest request) throws IOException {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.READ_REDACTED);

        FamilyPhoto photo = photoRepository.findByIdAndPublicationId(photoId, pubId)
                .orElseThrow(() -> new NotFoundException("照片不存在"));
        Optional<PublicationAccess> access = viewerAccess(subject, pubId);
        List<FamilyPhotoTag> tags = tagRepository.findByPhotoIdOrderByIdAsc(photoId);
        if (!canExposeGalleryPhoto(pubId, tags, access)) {
            throw new com.genealogy.server.exception.ForbiddenException("无权访问该照片");
        }

        byte[] data;
        try {
            data = binaryStorage.get(photo.getStorageKey());
        } catch (java.nio.file.NoSuchFileException e) {
            return ResponseEntity.notFound().build();
        }
        if (data == null) {
            return ResponseEntity.notFound().build();
        }

        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate())
                .eTag("\"gallery-" + photo.getId() + "\"")
                .header(HttpHeaders.CONTENT_TYPE, photo.getMimeType())
                .body(data);
    }

    @Operation(summary = "更新照片档案信息")
    @PutMapping("/{photoId}")
    @Transactional
    public ApiResponse<Map<String, Object>> update(
            @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            @PathVariable @Positive(message = "照片 ID 必须为正数") Long photoId,
            @Valid @RequestBody UpdateFamilyPhotoRequest body,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.EDIT);

        FamilyPhoto photo = photoRepository.findByIdAndPublicationId(photoId, pubId)
                .orElseThrow(() -> new NotFoundException("照片不存在"));

        photo.setTitle(trimToNull(body.title(), 160));
        photo.setTakenYear(body.takenYear());
        photo.setTakenDate(trimToNull(body.takenDate(), 64));
        photo.setLocation(trimToNull(body.location(), 160));
        photo.setStory(trimToNull(body.story(), 4000));

        FamilyPhoto saved = photoRepository.save(photo);
        List<FamilyPhotoTag> tags = tagRepository.findByPhotoIdOrderByIdAsc(saved.getId());
        return ApiResponse.success("照片档案已更新", toDto(saved, tags, Optional.empty()));
    }

    @Operation(summary = "删除家族相册照片")
    @DeleteMapping("/{photoId}")
    @Transactional
    public ApiResponse<Void> delete(
            @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            @PathVariable @Positive(message = "照片 ID 必须为正数") Long photoId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.EDIT);

        FamilyPhoto photo = photoRepository.findByIdAndPublicationId(photoId, pubId)
                .orElseThrow(() -> new NotFoundException("照片不存在"));

        String storageKey = photo.getStorageKey();
        tagRepository.deleteByPhotoId(photo.getId());
        photoRepository.delete(photo);
        StorageTransactions.deleteAfterCommit(binaryStorage, storageKey);

        return ApiResponse.success("照片已删除", null);
    }

    @Operation(summary = "在照片上标注家族成员点位")
    @PostMapping("/{photoId}/tags")
    @Transactional
    public ApiResponse<Map<String, Object>> addTag(
            @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            @PathVariable @Positive(message = "照片 ID 必须为正数") Long photoId,
            @Valid @RequestBody FamilyPhotoTagRequest body,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.EDIT);

        photoRepository.findByIdAndPublicationId(photoId, pubId)
                .orElseThrow(() -> new NotFoundException("照片不存在"));

        String normalizedPersonId = body.personId().trim();
        if (personRepository.findByPublicationIdAndPersonId(pubId, normalizedPersonId).isEmpty()) {
            throw new BadRequestException("标注的人物不属于当前族谱");
        }

        FamilyPhotoTag tag = new FamilyPhotoTag();
        tag.setPhotoId(photoId);
        tag.setPersonId(normalizedPersonId);
        tag.setPersonName(body.personName().trim());
        tag.setPosX(body.posX());
        tag.setPosY(body.posY());

        FamilyPhotoTag saved = tagRepository.save(tag);
        return ApiResponse.success("人物标注已添加", toTagDto(saved, Optional.empty()));
    }

    @Operation(summary = "删除照片人物标注")
    @DeleteMapping("/{photoId}/tags/{tagId}")
    @Transactional
    public ApiResponse<Void> deleteTag(
            @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            @PathVariable @Positive(message = "照片 ID 必须为正数") Long photoId,
            @PathVariable @Positive(message = "标注 ID 必须为正数") Long tagId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.EDIT);

        photoRepository.findByIdAndPublicationId(photoId, pubId)
                .orElseThrow(() -> new NotFoundException("照片不存在"));

        FamilyPhotoTag tag = tagRepository.findByIdAndPhotoId(tagId, photoId)
                .orElseThrow(() -> new NotFoundException("标注不存在"));
        tagRepository.delete(tag);

        return ApiResponse.success("标注已移除", null);
    }

    private Optional<PublicationAccess> viewerAccess(UserSubject subject, Long pubId) {
        Optional<PublicationAccess> access = authorizationService.getAccess(subject.getUserId(), pubId);
        return access.filter(value -> "VIEWER".equals(value.getRole()));
    }

    private boolean canExposeGalleryPhoto(Long pubId, List<FamilyPhotoTag> tags, Optional<PublicationAccess> access) {
        return canExposeGalleryPhoto(pubId, tags, access, null);
    }

    private boolean canExposeGalleryPhoto(Long pubId, List<FamilyPhotoTag> tags, Optional<PublicationAccess> access,
                                          Map<String, Person> personCache) {
        if (access.isEmpty()) return true;
        if (tags.isEmpty()) return false;
        for (FamilyPhotoTag tag : tags) {
            Person person = personCache != null
                    ? personCache.get(tag.getPersonId())
                    : personRepository.findByPublicationIdAndPersonId(pubId, tag.getPersonId()).orElse(null);
            if (person == null || !viewProjector.canExposePhoto(access.get().getRedactionProfile(), person.getDeceased())) {
                return false;
            }
        }
        return true;
    }

    private Map<String, Object> toDto(FamilyPhoto photo, List<FamilyPhotoTag> tags, Optional<PublicationAccess> access) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", photo.getId());
        map.put("publicationId", photo.getPublicationId());
        map.put("imageUrl", "/api/publications/" + photo.getPublicationId() + "/gallery/" + photo.getId() + "/image");
        map.put("title", photo.getTitle() != null ? photo.getTitle() : "");
        map.put("takenYear", photo.getTakenYear());
        map.put("takenDate", photo.getTakenDate() != null ? photo.getTakenDate() : "");
        map.put("location", photo.getLocation() != null ? photo.getLocation() : "");
        map.put("story", photo.getStory() != null ? photo.getStory() : "");
        map.put("uploadedBy", photo.getUploadedBy() != null ? photo.getUploadedBy() : "");
        map.put("createdAt", photo.getCreatedAt() != null ? photo.getCreatedAt().toString() : "");
        map.put("tags", tags.stream().map(tag -> toTagDto(tag, access)).toList());
        return map;
    }

    private Map<String, Object> toTagDto(FamilyPhotoTag tag, Optional<PublicationAccess> access) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", tag.getId());
        map.put("personId", tag.getPersonId());
        map.put("personName", access.map(value -> viewProjector.projectName(tag.getPersonName(), value.getRedactionProfile()))
                .orElse(tag.getPersonName()));
        map.put("posX", tag.getPosX());
        map.put("posY", tag.getPosY());
        return map;
    }

    private String trimToNull(String raw, int maxLen) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return null;
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }
}
