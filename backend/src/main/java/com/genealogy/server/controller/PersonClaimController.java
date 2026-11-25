package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.service.PersonClaimService;
import com.genealogy.server.service.PublicationAuthorizationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Positive;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@Validated
@Tag(name = "人物认领", description = "按需人物认领与直系家庭代管")
public class PersonClaimController {

    private final PersonClaimService claimService;
    private final CurrentUserResolver currentUserResolver;
    private final PublicationAuthorizationService authorizationService;

    public PersonClaimController(PersonClaimService claimService,
                                 CurrentUserResolver currentUserResolver,
                                 PublicationAuthorizationService authorizationService) {
        this.claimService = claimService;
        this.currentUserResolver = currentUserResolver;
        this.authorizationService = authorizationService;
    }

    @Operation(summary = "生成人物认领邀请码", description = "主修人为指定人物生成一次性 7 天认领码")
    @PostMapping("/api/publications/{pubId}/claims/invites")
    public ApiResponse<Map<String, Object>> createInvite(
            @PathVariable @Positive Long pubId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.MANAGE_ACCESS);

        Long personDbId = parsePositiveLong(body == null ? null : body.get("personDbId"), "personDbId");
        return ApiResponse.success(claimService.createInvite(pubId, personDbId, subject.getUserId()));
    }

    @Operation(summary = "兑换认领邀请码", description = "已登录用户凭认领码直接完成人物认领并获取查看权限")
    @PostMapping("/api/claims/redeem")
    public ApiResponse<Map<String, Object>> redeemInvite(
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        Long userId = currentUserResolver.requireUserId(request);
        String code = body == null ? null : (String) body.get("code");
        return ApiResponse.success("认领成功", claimService.redeemInvite(code, userId));
    }

    @Operation(summary = "提交人物认领申请", description = "用户在族谱内自助申请认领指定人物")
    @PostMapping("/api/publications/{pubId}/claims")
    public ApiResponse<Map<String, Object>> submitClaim(
            @PathVariable @Positive Long pubId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        Long userId = currentUserResolver.requireUserId(request);
        Long personDbId = parsePositiveLong(body == null ? null : body.get("personDbId"), "personDbId");
        String verifyNote = body == null ? null : (String) body.get("verifyNote");
        return ApiResponse.success("认领申请已提交", claimService.submitClaimRequest(pubId, personDbId, userId, verifyNote));
    }

    @Operation(summary = "获取认领列表", description = "主修人查看族谱内所有人物认领记录")
    @GetMapping("/api/publications/{pubId}/claims")
    public ApiResponse<List<Map<String, Object>>> listClaims(
            @PathVariable @Positive Long pubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.MANAGE_ACCESS);
        return ApiResponse.success(claimService.listClaims(pubId));
    }

    @Operation(summary = "审批通过认领申请", description = "主修人同意认领申请并授予查看权限")
    @PostMapping("/api/publications/{pubId}/claims/{claimId}/approve")
    public ApiResponse<Map<String, Object>> approveClaim(
            @PathVariable @Positive Long pubId,
            @PathVariable @Positive Long claimId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.MANAGE_ACCESS);
        return ApiResponse.success("已批准认领", claimService.approveClaim(pubId, claimId, subject.getUserId()));
    }

    @Operation(summary = "解除人物认领", description = "主修人解除人物认领绑定并精准回收本族谱查看权限")
    @PostMapping("/api/publications/{pubId}/claims/{claimId}/revoke")
    public ApiResponse<Void> revokeClaim(
            @PathVariable @Positive Long pubId,
            @PathVariable @Positive Long claimId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.MANAGE_ACCESS);
        claimService.revokeClaim(pubId, claimId, subject.getUserId());
        return ApiResponse.success("已解除认领", null);
    }

    private Long parsePositiveLong(Object raw, String field) {
        if (raw instanceof Number number && number.longValue() > 0) {
            return number.longValue();
        }
        if (raw instanceof String s && !s.isBlank()) {
            try {
                long parsed = Long.parseLong(s.trim());
                if (parsed > 0) return parsed;
            } catch (NumberFormatException ignored) {
                // fall through
            }
        }
        throw new BadRequestException("无效的 " + field);
    }
}
