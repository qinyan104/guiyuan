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
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.UserService;
import com.genealogy.server.service.PhotoService;
import com.genealogy.server.storage.BinaryStorage;
import com.genealogy.server.storage.StorageTransactions;
import org.springframework.transaction.annotation.Transactional;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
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
    private final PhotoService photoService;
    private final BinaryStorage binaryStorage;
    private final UserRepository userRepository;

    @Value("${app.avatar.max-file-size-bytes:5242880}")
    private long maxAvatarSizeBytes;

    public ProfileController(UserService userService,
                             PersonClaimRepository personClaimRepository,
                             PersonRepository personRepository,
                             PhotoService photoService,
                             UserRepository userRepository, BinaryStorage binaryStorage) {
        this.userService = userService;
        this.personClaimRepository = personClaimRepository;
        this.personRepository = personRepository;
        this.photoService = photoService;
        this.binaryStorage = binaryStorage;
        this.userRepository = userRepository;
    }

    @Operation(summary = "修改密码", description = "用户修改自己的登录密码")
    @PutMapping("/password")
    public ApiResponse<Void> changePassword(@Valid @RequestBody(required = false) ChangePasswordRequest body, Authentication authentication) {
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
    public ApiResponse<Void> changeNickname(@Valid @RequestBody(required = false) ChangeNicknameRequest body, Authentication authentication) {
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
    @Transactional(rollbackFor = IOException.class)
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
        byte[] data = file.getBytes();
        if (!UploadContentValidator.hasExpectedSignature(data, contentType)) {
            return ApiResponse.error(400, "文件内容与声明的格式不一致");
        }
        if (!UploadContentValidator.hasValidImageDimensions(data, contentType)) {
            return ApiResponse.error(400, "图片内容无效或尺寸超出限制");
        }

        // Always store a public avatar file under avatars/ and persist it on User
        String extension = Optional.ofNullable(file.getOriginalFilename())
                .map(f -> f.contains(".") ? f.substring(f.lastIndexOf(".")) : ".jpg")
                .orElse(".jpg");
        if (!Set.of(".jpg", ".jpeg", ".png", ".gif", ".webp").contains(extension.toLowerCase())) {
            extension = ".jpg";
        }
        String filename = UUID.randomUUID() + extension.toLowerCase();
        String avatarUrl = "/api/photos/avatars/" + filename;
        StorageTransactions.put(binaryStorage, "avatars/" + filename, data);

        User user = userRepository.findByUsername(username).orElse(null);
        if (user != null) {
            String previousAvatarUrl = user.getAvatarUrl();
            user.setAvatarUrl(avatarUrl);
            userRepository.save(user);

            if (previousAvatarUrl != null && previousAvatarUrl.startsWith("/api/photos/avatars/")) {
                String oldFile = previousAvatarUrl.substring("/api/photos/avatars/".length());
                if (!oldFile.isBlank() && !oldFile.contains("/") && !oldFile.contains("\\") && !oldFile.contains("..")) {
                    StorageTransactions.deleteAfterCommit(binaryStorage, "avatars/" + oldFile);
                }
            }
        }

        // If the user has claimed a person in a genealogy, also sync that person's photo
        Optional<PersonClaim> claim = user != null
            ? personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(user.getId(), "ACTIVE")
            : Optional.empty();
        if (claim.isPresent()) {
            Person person = personRepository.findById(claim.get().getPersonDbId()).orElse(null);
            if (person != null) {
                if (person.getPhotoId() != null) {
                    photoService.deletePhotoForPerson(person.getPhotoId(), person.getId());
                }
                Photo photo = photoService.storePhoto(person.getId(), contentType, data);
                person.setPhotoId(photo.getId());
                personRepository.save(person);
            }
        }

        return ApiResponse.success("头像上传成功", avatarUrl);
    }
}
