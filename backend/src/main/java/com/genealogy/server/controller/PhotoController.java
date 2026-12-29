package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.exception.ForbiddenException;
import com.genealogy.server.util.UploadContentValidator;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationViewProjector;
import com.genealogy.server.service.PhotoService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Positive;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.TimeUnit;

@RestController
@Validated
@RequestMapping("/api/photos")
@Tag(name = "照片", description = "人物照片管理")
public class PhotoController {

    private static final Set<String> ALLOWED_IMAGE_TYPES = Set.of(
            "image/jpeg", "image/png", "image/gif", "image/webp"
    );

    private final PhotoRepository photoRepository;
    private final PhotoService photoService;
    private final PersonRepository personRepository;
    private final CurrentUserResolver currentUserResolver;
    private final PublicationAuthorizationService authorizationService;
    private final PublicationViewProjector viewProjector;
    private final long maxPhotoSizeBytes;

    public PhotoController(PhotoRepository photoRepository, PersonRepository personRepository,
                           CurrentUserResolver currentUserResolver, PublicationAuthorizationService authorizationService,
                           PublicationViewProjector viewProjector, PhotoService photoService,
                           @Value("${app.photo.max-file-size-bytes:10485760}") long maxPhotoSizeBytes) {
        this.photoRepository = photoRepository;
        this.photoService = photoService;
        this.personRepository = personRepository;
        this.currentUserResolver = currentUserResolver;
        this.authorizationService = authorizationService;
        this.viewProjector = viewProjector;
        this.maxPhotoSizeBytes = maxPhotoSizeBytes;
    }

    @Operation(summary = "上传照片", description = "为族谱中的人物上传照片")
    @PostMapping
    @Transactional(rollbackFor = IOException.class)
    public ApiResponse<Map<String, Object>> upload(@Parameter(description = "照片文件") @RequestParam("file") MultipartFile file,
                                                   @Parameter(description = "人物ID") @RequestParam("personId") String personId,
                                                   @Parameter(description = "族谱ID") @RequestParam("publicationId") @Positive(message = "族谱 ID 必须为正数") Long publicationId,
                                                   HttpServletRequest request) throws IOException {
        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_IMAGE_TYPES.contains(contentType)) {
            return ApiResponse.error("仅支持 JPG、PNG、GIF、WebP 格式的图片");
        }
        if (file.getSize() > maxPhotoSizeBytes) {
            return ApiResponse.error("图片大小不能超过 " + formatMegabytes(maxPhotoSizeBytes));
        }

        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, publicationId, AccessPermission.EDIT);

        byte[] content = file.getBytes();
        if (!UploadContentValidator.hasExpectedSignature(content, contentType)) {
            return ApiResponse.error("文件内容与声明的格式不一致");
        }
        if (!UploadContentValidator.hasValidImageDimensions(content, contentType)) {
            return ApiResponse.error("图片内容无效或尺寸超出限制");
        }

        Person person = personRepository.findByPublicationIdAndPersonId(publicationId, personId)
                .orElseThrow(() -> new NotFoundException("人物不存在"));

        photoService.deletePhotosForPersons(List.of(person.getId()));
        Photo photo = photoService.storePhoto(person.getId(), contentType, content);

        person.setPhotoId(photo.getId());
        personRepository.save(person);

        return ApiResponse.success("上传成功", Map.of("id", photo.getId()));
    }

    @Operation(summary = "获取照片", description = "根据ID获取照片数据")
    @GetMapping("/{id}")
    public ResponseEntity<byte[]> get(@Parameter(description = "照片ID") @PathVariable @Positive(message = "照片 ID 必须为正数") Long id, HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);

        Photo photo = photoRepository.findById(id).orElse(null);
        if (photo == null || photo.getPersonDbId() == null) {
            return ResponseEntity.notFound().build();
        }

        Person person = personRepository.findById(photo.getPersonDbId()).orElse(null);
        if (person == null) {
            return ResponseEntity.notFound().build();
        }

        authorizationService.require(subject, person.getPublicationId(), AccessPermission.READ_REDACTED);
        Optional<PublicationAccess> access = authorizationService.getAccess(subject.getUserId(), person.getPublicationId());
        if (access.isPresent() && "VIEWER".equals(access.get().getRole())
                && !viewProjector.canExposePhoto(access.get().getRedactionProfile(), person.getDeceased())) {
            throw new ForbiddenException("无权访问该照片");
        }

        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate())
                .eTag("\"" + photo.getId() + "\"")
                .header(HttpHeaders.CONTENT_TYPE, photo.getMimeType())
                .body(photoService.readPhotoData(photo));
    }

    @Operation(summary = "删除照片", description = "删除指定的人物照片")
    @DeleteMapping("/{id}")
    @Transactional
    public ApiResponse<Void> delete(@Parameter(description = "照片ID") @PathVariable @Positive(message = "照片 ID 必须为正数") Long id, HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);

        Photo photo = photoRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("照片不存在"));
        if (photo.getPersonDbId() == null) {
            throw new NotFoundException("关联人物不存在");
        }
        Person person = personRepository.findById(photo.getPersonDbId())
                .orElseThrow(() -> new NotFoundException("关联人物不存在"));

        authorizationService.require(subject, person.getPublicationId(), AccessPermission.EDIT);

        if (id.equals(person.getPhotoId())) {
            person.setPhotoId(null);
            personRepository.save(person);
        }
        photoService.deletePhoto(photo);

        return ApiResponse.success("删除成功", null);
    }
    private String formatMegabytes(long bytes) {
        long megabytes = Math.max(1, bytes / (1024 * 1024));
        return megabytes + "MB";
    }
}
