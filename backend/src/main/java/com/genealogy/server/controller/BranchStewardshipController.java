package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.service.BranchStewardshipService;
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
@Tag(name = "分房承包", description = "一键分房裂变、按需展开与支谱归宗同步")
public class BranchStewardshipController {

    private final BranchStewardshipService stewardshipService;
    private final CurrentUserResolver currentUserResolver;
    private final PublicationAuthorizationService authorizationService;

    public BranchStewardshipController(BranchStewardshipService stewardshipService,
                                       CurrentUserResolver currentUserResolver,
                                       PublicationAuthorizationService authorizationService) {
        this.stewardshipService = stewardshipService;
        this.currentUserResolver = currentUserResolver;
        this.authorizationService = authorizationService;
    }

    @Operation(summary = "一键裂变分房", description = "从总谱提取支系生成独立子谱并挂载")
    @PostMapping("/api/publications/{masterPubId}/branches/split")
    public ApiResponse<Map<String, Object>> splitBranch(
            @PathVariable @Positive Long masterPubId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, masterPubId, AccessPermission.MANAGE_ACCESS);

        String rootPersonId = body == null ? null : (String) body.get("rootPersonId");
        if (rootPersonId == null || rootPersonId.isBlank()) {
            throw new BadRequestException("rootPersonId 不能为空");
        }
        String branchTitle = body.get("branchTitle") instanceof String s ? s : null;
        Long stewardUserId = body.get("stewardUserId") instanceof Number n ? n.longValue() : null;

        return ApiResponse.success("分房成功",
                stewardshipService.splitBranch(masterPubId, rootPersonId.trim(), branchTitle, stewardUserId, subject));
    }

    @Operation(summary = "按需加载单个挂载支谱", description = "折叠模式下按挂载点按需拉取支谱子树")
    @GetMapping("/api/publications/{id}/mounts/{personId}")
    public ApiResponse<Map<String, Object>> loadMount(
            @PathVariable @Positive Long id,
            @PathVariable String personId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.READ_FULL);
        return ApiResponse.success(stewardshipService.loadSingleMount(id, personId, subject));
    }

    @Operation(summary = "查询支谱的总谱挂载来源", description = "支谱侧提交归宗前自动解析总谱与挂载节点")
    @GetMapping("/api/publications/{branchPubId}/mount-source")
    public ApiResponse<Map<String, Object>> mountSource(
            @PathVariable @Positive Long branchPubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, branchPubId, AccessPermission.READ_FULL);
        return ApiResponse.success(stewardshipService.resolveMountSource(branchPubId));
    }

    @Operation(summary = "提交支谱归宗同步", description = "分房负责人提交当前修订版本供总谱主修人验收")
    @PostMapping("/api/publications/{branchPubId}/sync-requests")
    public ApiResponse<Map<String, Object>> submitSync(
            @PathVariable @Positive Long branchPubId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, branchPubId, AccessPermission.EDIT);

        Long masterPubId = body != null && body.get("masterPublicationId") instanceof Number n ? n.longValue() : null;
        String mountPersonId = body != null && body.get("mountPersonId") instanceof String s ? s.trim() : null;
        String summary = body != null && body.get("summary") instanceof String s ? s : null;
        if (masterPubId == null || masterPubId <= 0) {
            throw new BadRequestException("masterPublicationId 不能为空");
        }
        return ApiResponse.success("已提交归宗同步",
                stewardshipService.submitSyncRequest(branchPubId, masterPubId, mountPersonId, summary, subject));
    }

    @Operation(summary = "查看总谱收到的支谱同步申请")
    @GetMapping("/api/publications/{masterPubId}/sync-requests")
    public ApiResponse<List<Map<String, Object>>> listSyncRequests(
            @PathVariable @Positive Long masterPubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, masterPubId, AccessPermission.MANAGE_ACCESS);
        return ApiResponse.success(stewardshipService.listSyncRequests(masterPubId));
    }

    @Operation(summary = "采纳支谱同步申请")
    @PostMapping("/api/publications/{masterPubId}/sync-requests/{reqId}/accept")
    public ApiResponse<Map<String, Object>> acceptSync(
            @PathVariable @Positive Long masterPubId,
            @PathVariable @Positive Long reqId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, masterPubId, AccessPermission.MANAGE_ACCESS);
        return ApiResponse.success("已采纳支谱更新", stewardshipService.acceptSyncRequest(masterPubId, reqId, subject));
    }

    @Operation(summary = "驳回支谱同步申请")
    @PostMapping("/api/publications/{masterPubId}/sync-requests/{reqId}/reject")
    public ApiResponse<Map<String, Object>> rejectSync(
            @PathVariable @Positive Long masterPubId,
            @PathVariable @Positive Long reqId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, masterPubId, AccessPermission.MANAGE_ACCESS);
        return ApiResponse.success("已驳回支谱更新", stewardshipService.rejectSyncRequest(masterPubId, reqId, subject));
    }
}
