package com.genealogy.server.controller;

import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.dto.ChangeNicknameRequest;
import com.genealogy.server.dto.ChangePasswordRequest;
import com.genealogy.server.util.UploadContentValidator;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/user")
@Tag(name = "个人资料", description = "用户个人信息管理")
public class ProfileController {

    private final UserService userService;
    private final PersonClaimRepository personClaimRepository;
    private final PersonRepository personRepository;
    private final PhotoRepository photoRepository;
    private final UserRepository userRepository;

    @Value("${app.upload.dir:uploads/avatars}")
    private String avatarUploadDir;

    @Value("${app.avatar.max-file-size-bytes:5242880}")
    private long maxAvatarSizeBytes;

    public ProfileController(UserService userService,
                             PersonClaimRepository personClaimRepository,
                             PersonRepository personRepository,
                             PhotoRepository photoRepository,
                             UserRepository userRepository) {
        this.userService = userService;
        this.personClaimRepository = personClaimRepository;
        this.personRepository = personRepository;
        this.photoRepository = photoRepository;
        this.userRepository = userRepository;
    }

    @Operation(summary = "修改密码", description = "用户修改自己的登录密码")
    @PutMapping("/password")
    public ApiResponse<Void> changePassword(@RequestBody(required = false) ChangePasswordRequest body, Authentication authentication) {
        String username = authentication.getName();
        String oldPassword = body == null ? null : body.oldPassword();
        String newPassword = body == null ? null : body.newPassword();

        if (oldPassword == null || oldPassword.isBlank()) {
            return ApiResponse.error(400, "请输入当前密码");
        }
        if (newPassword == null || newPassword.length() < 8) {
            return ApiResponse.error(400, "新密码至少8个字符");
        }
        if (!newPassword.matches("^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d).+$")) {
            return ApiResponse.error(400, "新密码须包含大小写字母和数字");
        }

        userService.changePassword(username, oldPassword, newPassword);
        return ApiResponse.success("密码修改成功", null);
    }

    @Operation(summary = "修改昵称", description = "用户修改自己的昵称")
    @PutMapping("/nickname")
    public ApiResponse<Void> changeNickname(@RequestBody(required = false) ChangeNicknameRequest body, Authentication authentication) {
        String username = authentication.getName();
        String nickname = body == null ? null : body.nickname();

        if (nickname == null || nickname.isBlank()) {
            return ApiResponse.error(400, "昵称不能为空");
        }

        userService.changeNickname(username, nickname.trim());
        return ApiResponse.success("昵称修改成功", null);
    }

    @Operation(summary = "上传头像", description = "上传用户头像图片")
    @PostMapping("/avatar")
    public ApiResponse<String> uploadAvatar(@Parameter(description = "头像图片文件") @RequestParam("file") MultipartFile file, Authentication authentication) throws IOException {
        String username = authentication.getName();

        if (file.isEmpty()) {
            return ApiResponse.error(400, "文件不能为空");
        }
        if (file.getSize() > maxAvatarSizeBytes) {
            return ApiResponse.error(400, "头像大小不能超过 5MB");
        }

        // Validate file type
        String contentType = file.getContentType();
        if (contentType == null || !Set.of("image/jpeg", "image/png", "image/gif", "image/webp").contains(contentType)) {
            return ApiResponse.error(400, "仅支持图片文件");
        }
        if (!UploadContentValidator.hasExpectedSignature(file.getBytes(), contentType)) {
            return ApiResponse.error(400, "文件内容与声明的格式不一致");
        }

        // Ensure upload directory exists
        Path uploadPath = Path.of(avatarUploadDir).normalize();
        Files.createDirectories(uploadPath);

        // Use UUID filename to avoid path traversal and username exposure
        String extension = Optional.ofNullable(file.getOriginalFilename())
                .map(f -> f.contains(".") ? f.substring(f.lastIndexOf(".")) : ".jpg")
                .orElse(".jpg");
        // Only allow common image extensions
        if (!Set.of(".jpg", ".jpeg", ".png", ".gif", ".webp").contains(extension.toLowerCase())) {
            extension = ".jpg";
        }
        String filename = UUID.randomUUID() + extension;
        Path targetPath = uploadPath.resolve(filename).normalize();
        // Ensure target is still within the upload directory
        if (!targetPath.startsWith(uploadPath)) {
            return ApiResponse.error(400, "无效的文件名");
        }
        Files.copy(file.getInputStream(), targetPath, StandardCopyOption.REPLACE_EXISTING);

        byte[] data = Files.readAllBytes(targetPath);

        // Create Photo record and associate with the user's person
        User user = userRepository.findByUsername(username).orElse(null);
        Optional<PersonClaim> claim = user != null
            ? personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(user.getId(), "ACTIVE")
            : Optional.empty();
        if (claim.isPresent()) {
            Person person = personRepository.findById(claim.get().getPersonDbId()).orElse(null);
            if (person != null) {
                // Delete old photo if exists
                if (person.getPhotoId() != null) {
                    photoRepository.deleteById(person.getPhotoId());
                }
                // Create new photo
                Photo photo = new Photo();
                photo.setPersonDbId(person.getId());
                photo.setMimeType(contentType);
                photo.setData(data);
                photo = photoRepository.save(photo);
                // Update person
                person.setPhotoId(photo.getId());
                personRepository.save(person);
            }
        }

        String photoId = claim.isPresent()
            ? personRepository.findById(claim.get().getPersonDbId()).map(p -> String.valueOf(p.getPhotoId())).orElse(null)
            : null;
        String avatarUrl = photoId != null ? "/api/photos/" + photoId : "/api/photos/avatars/" + filename;

        return ApiResponse.success("头像上传成功", avatarUrl);
    }
}
