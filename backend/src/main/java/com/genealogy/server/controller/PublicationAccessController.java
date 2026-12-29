package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.AddAccessRequest;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.dto.UpdateAccessRequest;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.AuditLogService;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@Validated
@RequestMapping("/api/publications/{id}/access")
@Tag(name = "族谱权限", description = "族谱协作者权限管理")
public class PublicationAccessController {

    private static final Set<String> ALLOWED_ROLES = Set.of("EDITOR", "VIEWER");

    private final PublicationAuthorizationService authorizationService;
    private final CurrentUserResolver currentUserResolver;
    private final PublicationAccessRepository accessRepository;
    private final PersonClaimRepository personClaimRepository;
    private final UserRepository userRepository;
    private final AuditLogService auditLogService;
    private final PublicationService publicationService;

    public PublicationAccessController(PublicationAuthorizationService authorizationService,
                                       CurrentUserResolver currentUserResolver,
                                       PublicationAccessRepository accessRepository,
                                       PersonClaimRepository personClaimRepository,
                                       UserRepository userRepository,
                                       AuditLogService auditLogService,
                                       PublicationService publicationService) {
        this.authorizationService = authorizationService;
        this.currentUserResolver = currentUserResolver;
        this.accessRepository = accessRepository;
        this.personClaimRepository = personClaimRepository;
        this.userRepository = userRepository;
        this.auditLogService = auditLogService;
        this.publicationService = publicationService;
    }

    @Operation(summary = "获取协作者列表", description = "获取族谱的所有协作者及其权限")
    @GetMapping
    public ApiResponse<List<Map<String, Object>>> listAccess(@Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long id, HttpServletRequest request) {
        authorizationService.require(currentUserResolver.requireSubject(request), id, AccessPermission.MANAGE_ACCESS);

        List<PublicationAccess> accessList = accessRepository.findByPublicationId(id);
        List<Long> userIds = accessList.stream().map(PublicationAccess::getUserId).distinct().toList();
        Map<Long, User> usersById = new LinkedHashMap<>();
        if (!userIds.isEmpty()) {
            for (User user : userRepository.findAllById(userIds)) {
                usersById.put(user.getId(), user);
            }
        }

        List<Map<String, Object>> result = accessList.stream()
                .filter(access -> usersById.containsKey(access.getUserId()))
                .map(access -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", access.getId());
                    m.put("userId", access.getUserId());
                    m.put("role", access.getRole());
                    m.put("redactionProfile", access.getRedactionProfile());
                    m.put("createdAt", access.getCreatedAt());
                    User user = usersById.get(access.getUserId());
                    m.put("username", user.getUsername());
                    m.put("nickname", user.getNickname() != null ? user.getNickname() : user.getUsername());
                    return m;
                }).toList();

        return ApiResponse.success(result);
    }

    @Operation(summary = "添加协作者", description = "为族谱添加新的协作者")
    @PostMapping
    public ApiResponse<Map<String, Object>> addAccess(@Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long id, @Valid @RequestBody(required = false) AddAccessRequest body, HttpServletRequest request) {
        String username = currentUserResolver.requireUser(request).getUsername();
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.MANAGE_ACCESS);

        if (body == null) {
            throw new BadRequestException("请求体不能为空");
        }
        Long targetUserId = body.userId();
        String role = body.role();

        if (!ALLOWED_ROLES.contains(role)) {
            throw new BadRequestException("角色必须是 EDITOR 或 VIEWER");
        }

        if (targetUserId.equals(subject.getUserId())) {
            throw new BadRequestException("不能将自己添加为协作者");
        }

        if (accessRepository.findByPublicationIdAndUserId(id, targetUserId).isPresent()) {
            throw new BadRequestException("该用户已是协作者");
        }

        User targetUser = userRepository.findById(targetUserId)
                .orElseThrow(() -> new BadRequestException("用户不存在"));

        PublicationAccess access = new PublicationAccess();
        access.setPublicationId(id);
        access.setUserId(targetUserId);
        access.setRole(role);
        access.setRedactionProfile(body.redactionProfile());
        access.setCreatedBy(subject.getUserId());
        access = accessRepository.save(access);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", access.getId());

        auditLogService.record(username, "ADD_COLLABORATOR",
                "添加协作者「" + targetUser.getUsername() + "」角色为 " + role, id);
        return ApiResponse.success("协作者已添加", result);
    }

    @Operation(summary = "修改协作者权限", description = "修改协作者的角色和脱敏配置")
    @PutMapping("/{userId}")
    public ApiResponse<Void> updateAccess(@Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long id, @Parameter(description = "用户ID") @PathVariable @Positive(message = "用户 ID 必须为正数") Long userId,
                                          @Valid @RequestBody(required = false) UpdateAccessRequest body, HttpServletRequest request) {
        String username = currentUserResolver.requireUser(request).getUsername();
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.MANAGE_ACCESS);

        if (body == null) {
            throw new BadRequestException("请求体不能为空");
        }
        String newRole = body.role();
        if (!ALLOWED_ROLES.contains(newRole)) {
            throw new BadRequestException("角色必须是 EDITOR 或 VIEWER");
        }

        PublicationAccess access = accessRepository.findByPublicationIdAndUserId(id, userId)
                .orElseThrow(() -> new NotFoundException("找不到该用户的权限记录"));

        if (!ALLOWED_ROLES.contains(access.getRole())) {
            throw new BadRequestException("不能修改 OWNER 角色");
        }

        access.setRole(newRole);
        if (body.redactionProfile() != null) {
            access.setRedactionProfile(body.redactionProfile());
        }
        accessRepository.save(access);

        auditLogService.record(username, "UPDATE_COLLABORATOR_ROLE",
                "修改协作者角色为 " + newRole + (body.redactionProfile() != null ? ", 脱敏配置: " + body.redactionProfile() : ""), id);
        return ApiResponse.success("角色及配置已更新", null);
    }

    @Operation(summary = "移除协作者", description = "移除族谱的指定协作者")
    @DeleteMapping("/{userId}")
    @Transactional
    public ApiResponse<Void> removeAccess(@Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long id, @Parameter(description = "用户ID") @PathVariable @Positive(message = "用户 ID 必须为正数") Long userId, HttpServletRequest request) {
        String username = currentUserResolver.requireUser(request).getUsername();
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.MANAGE_ACCESS);

        PublicationAccess access = accessRepository.findByPublicationIdAndUserId(id, userId)
                .orElseThrow(() -> new NotFoundException("找不到该用户的权限记录"));

        if (!ALLOWED_ROLES.contains(access.getRole())) {
            throw new BadRequestException("不能移除 OWNER");
        }

        String targetUsername = userRepository.findById(access.getUserId())
                .map(User::getUsername)
                .orElse("未知用户");

        accessRepository.delete(access);

        // 级联撤销该用户在本族谱下所有有效/待审的人物认领，防止权限收回后仍保留认领读写通道。
        for (String status : List.of("ACTIVE", "PENDING")) {
            List<PersonClaim> claims = personClaimRepository.findAllByPublicationIdAndUserIdAndStatus(id, userId, status);
            for (PersonClaim claim : claims) {
                claim.setStatus("REVOKED");
                personClaimRepository.save(claim);
            }
        }

        auditLogService.record(username, "REMOVE_COLLABORATOR",
                "移除协作者「" + targetUsername + "」", id);
        return ApiResponse.success("协作者已移除", null);
    }

    @Operation(summary = "合并分支", description = "将指定人物的分支合并到主干")
    @PostMapping("/{personId}/merge")
    public ApiResponse<Void> mergeBranch(@Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long id, @Parameter(description = "人物ID") @PathVariable String personId, HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.MANAGE_ACCESS);
        publicationService.mergeBranch(id, personId, subject);
        return ApiResponse.success("分支已合并", null);
    }
}
