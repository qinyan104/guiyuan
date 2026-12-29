package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.exception.ForbiddenException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.UploadedFile;
import com.genealogy.server.repository.UploadedFileRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.util.UploadContentValidator;
import com.genealogy.server.storage.BinaryStorage;
import com.genealogy.server.storage.StorageTransactions;
import org.springframework.transaction.annotation.Transactional;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Positive;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Set;
import java.util.UUID;

@RestController
@Validated
@RequestMapping("/api")
@Tag(name = "文件", description = "文件上传管理")
public class FileController {

    private static final Logger log = LoggerFactory.getLogger(FileController.class);
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            ".jpg", ".jpeg", ".png", ".gif", ".webp", ".pdf"
    );

    private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
            "image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"
    );

    private final BinaryStorage binaryStorage;
    private final long maxFileSizeBytes;
    private final String publicBaseUrl;
    private final UploadedFileRepository uploadedFileRepository;
    private final CurrentUserResolver currentUserResolver;
    private final PublicationAuthorizationService authorizationService;

    public FileController(BinaryStorage binaryStorage,
                          @Value("${app.upload.max-file-size-bytes:26214400}") long maxFileSizeBytes,
                          @Value("${app.public-base-url:}") String publicBaseUrl,
                          UploadedFileRepository uploadedFileRepository,
                          CurrentUserResolver currentUserResolver,
                          PublicationAuthorizationService authorizationService) {
        this.binaryStorage = binaryStorage;
        this.maxFileSizeBytes = maxFileSizeBytes;
        this.publicBaseUrl = publicBaseUrl == null ? "" : publicBaseUrl.replaceAll("/+$", "");
        this.uploadedFileRepository = uploadedFileRepository;
        this.currentUserResolver = currentUserResolver;
        this.authorizationService = authorizationService;
    }

    @Operation(summary = "上传文件", description = "上传图片或PDF文件")
    @PostMapping("/upload")
    @Transactional
    public ApiResponse<String> uploadFile(@Parameter(description = "要上传的文件") @RequestParam("file") MultipartFile file,
                                          @RequestParam(value = "publicationId", required = false) @Positive(message = "族谱 ID 必须为正数") Long publicationId,
                                          HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        if (publicationId != null) {
            authorizationService.require(subject, publicationId, AccessPermission.EDIT);
        }

        if (file.isEmpty()) {
            return ApiResponse.error("文件不能为空");
        }

        if (file.getSize() > maxFileSizeBytes) {
            return ApiResponse.error("文件大小不能超过 " + formatMegabytes(maxFileSizeBytes));
        }

        String originalFilename = file.getOriginalFilename();
        String extension = "";
        if (originalFilename != null && originalFilename.contains(".")) {
            extension = originalFilename.substring(originalFilename.lastIndexOf(".")).toLowerCase();
        }

        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            return ApiResponse.error("不支持的文件类型，仅允许: " + String.join(", ", ALLOWED_EXTENSIONS));
        }

        String mimeType = file.getContentType();
        if (mimeType == null || !ALLOWED_MIME_TYPES.contains(mimeType)) {
            return ApiResponse.error("不支持的文件格式，仅允许图片和 PDF 文件");
        }
        String storageExtension = switch (mimeType) {
            case "image/jpeg" -> ".jpg";
            case "image/png" -> ".png";
            case "image/gif" -> ".gif";
            case "image/webp" -> ".webp";
            case "application/pdf" -> ".pdf";
            default -> "";
        };
        if (storageExtension.isEmpty()) {
            return ApiResponse.error("不支持的文件格式，仅允许图片和 PDF 文件");
        }
        if (".jpeg".equals(extension) && ".jpg".equals(storageExtension)) {
            // allow .jpeg for image/jpeg
        } else if (!extension.equals(storageExtension)) {
            return ApiResponse.error("文件扩展名与声明的文件格式不一致");
        }
        byte[] content;
        try {
            content = file.getBytes();
            if (!UploadContentValidator.hasExpectedSignature(content, mimeType)) {
                return ApiResponse.error("文件内容与声明的格式不一致");
            }
            if (mimeType.startsWith("image/") && !UploadContentValidator.hasValidImageDimensions(content, mimeType)) {
                return ApiResponse.error("图片内容无效或尺寸超出限制");
            }
        } catch (IOException e) {
            return ApiResponse.error("无法读取文件内容");
        }

        String storageKey = null;
        try {
            String newFilename = UUID.randomUUID() + storageExtension;
            StorageTransactions.put(binaryStorage, newFilename, content);
            storageKey = newFilename;

            UploadedFile uploadedFile = new UploadedFile();
            uploadedFile.setStorageKey(newFilename);
            uploadedFile.setOriginalName(originalFilename);
            uploadedFile.setMimeType(mimeType);
            uploadedFile.setSize(file.getSize());
            uploadedFile.setOwnerUserId(subject.getUserId());
            uploadedFile.setPublicationId(publicationId);
            uploadedFile = uploadedFileRepository.save(uploadedFile);
            String fileUrl = (publicBaseUrl.isBlank() ? "" : publicBaseUrl) + "/api/files/" + uploadedFile.getId();
            return ApiResponse.success("上传成功", fileUrl);
        } catch (IOException e) {
            deletePartialUpload(storageKey, e);
            return ApiResponse.error("文件上传失败，请稍后重试");
        } catch (RuntimeException e) {
            deletePartialUpload(storageKey, e);
            throw e;
        }
    }
    @GetMapping("/files/{id}")
    public ResponseEntity<byte[]> download(@PathVariable @Positive(message = "文件 ID 必须为正数") Long id, HttpServletRequest request) throws IOException {
        UserSubject subject = currentUserResolver.requireSubject(request);
        UploadedFile uploadedFile = uploadedFileRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("文件不存在"));
        if (uploadedFile.getPublicationId() != null) {
            // 原始附件不做脱敏，只允许可编辑成员读取，避免 VIEWER 下载扫描件等原始资料。
            authorizationService.require(subject, uploadedFile.getPublicationId(), AccessPermission.EDIT);
        } else if (!uploadedFile.getOwnerUserId().equals(subject.getUserId())) {
            throw new ForbiddenException("无权访问该文件");
        }
        byte[] content;
        try {
            if (!binaryStorage.exists(uploadedFile.getStorageKey())) throw new NotFoundException("文件不存在");
            content = binaryStorage.get(uploadedFile.getStorageKey());
        } catch (IOException e) {
            throw new NotFoundException("文件不存在");
        }
        String disposition = "application/pdf".equalsIgnoreCase(uploadedFile.getMimeType())
                ? "attachment"
                : "inline";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, uploadedFile.getMimeType())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition)
                .header("Content-Security-Policy", "default-src 'none'; sandbox")
                .header("X-Content-Type-Options", "nosniff")
                .body(content);
    }

    private void deletePartialUpload(String storageKey, Exception originalException) {
        if (storageKey == null) return;
        try {
            binaryStorage.delete(storageKey);
        } catch (IOException | RuntimeException cleanupException) {
            originalException.addSuppressed(cleanupException);
            log.warn("清理失败的上传文件 {} 时出错", storageKey, cleanupException);
        }
    }

    private String formatMegabytes(long bytes) {
        long megabytes = Math.max(1, bytes / (1024 * 1024));
        return megabytes + "MB";
    }
}
