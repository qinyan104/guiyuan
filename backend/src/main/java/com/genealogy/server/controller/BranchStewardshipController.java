package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.dto.SplitBranchRequest;
import com.genealogy.server.dto.SubmitBranchSyncRequest;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.service.AuditLogService;
import com.genealogy.server.service.BranchStewardshipService;
import com.genealogy.server.service.PublicationAuthorizationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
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
    private final AuditLogService auditLogService;

    public BranchStewardshipController(BranchStewardshipService stewardshipService,
                                       CurrentUserResolver currentUserResolver,
                                       PublicationAuthorizationService authorizationService,
                                       AuditLogService auditLogService) {
        this.stewardshipService = stewardshipService;
        this.currentUserResolver = currentUserResolver;
        this.authorizationService = authorizationService;
        this.auditLogService = auditLogService;
    }

    @Operation(summary = "一键裂变分房", description = "从总谱提取支系生成独立子谱并挂载")
    @PostMapping("/api/publications/{masterPubId}/branches/split")
    public ApiResponse<Map<String, Object>> splitBranch(
            @PathVariable @Positive Long masterPubId,
            @Valid @RequestBody(required = false) SplitBranchRequest body,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, masterPubId, AccessPermission.MANAGE_ACCESS);

        if (body == null || body.rootPersonId() == null || body.rootPersonId().isBlank()) {
            throw new BadRequestException("rootPersonId 不能为空");
        }
        return ApiResponse.success("分房成功",
                stewardshipService.splitBranch(masterPubId, body.rootPersonId().trim(), body.branchTitle(), body.stewardUserId(), subject));
    }

    @Operation(summary = "按需加载单个挂载支谱", description = "折叠模式下按挂载点按需拉取支谱子树")
    @GetMapping("/api/publications/{id}/mounts/{personId}")
    public ApiResponse<Map<String, Object>> loadMount(
            @PathVariable @Positive Long id,
            @PathVariable String personId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.READ_REDACTED);
        return ApiResponse.success(stewardshipService.loadSingleMount(id, personId, subject));
    }

    @Operation(summary = "查询支谱的总谱挂载来源", description = "支谱侧提交归宗前自动解析总谱与挂载节点")
    @GetMapping("/api/publications/{branchPubId}/mount-source")
    public ApiResponse<Map<String, Object>> mountSource(
            @PathVariable @Positive Long branchPubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, branchPubId, AccessPermission.READ_REDACTED);
        Map<String, Object> source = stewardshipService.resolveMountSource(branchPubId);
        Object masterId = source.get("masterPublicationId");
        if (!(masterId instanceof Long masterPublicationId)
                || !authorizationService.can(subject, masterPublicationId, AccessPermission.READ_FULL)) {
            // 支谱成员未必有总谱访问权：无总谱权限时只返回挂载定位所需的 ID，不泄露总谱标题与人物姓名。
            source.remove("masterTitle");
            source.remove("mountPersonName");
        }
        return ApiResponse.success(source);
    }

    @Operation(summary = "提交支谱归宗同步", description = "分房负责人提交当前修订版本供总谱主修人验收")
    @PostMapping("/api/publications/{branchPubId}/sync-requests")
    public ApiResponse<Map<String, Object>> submitSync(
            @PathVariable @Positive Long branchPubId,
            @Valid @RequestBody(required = false) SubmitBranchSyncRequest body,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, branchPubId, AccessPermission.EDIT);

        if (body == null || body.masterPublicationId() == null || body.masterPublicationId() <= 0) {
            throw new BadRequestException("masterPublicationId 不能为空");
        }
        String mountPersonId = body.mountPersonId() != null ? body.mountPersonId().trim() : null;
        return ApiResponse.success("已提交归宗同步",
                stewardshipService.submitSyncRequest(branchPubId, body.masterPublicationId(), mountPersonId, body.summary(), subject));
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

    @Operation(summary = "采纳支谱同步申请", description = "默认按基线自动合并；force=true 时在人工核对差异后以支谱覆盖总谱并记录审计日志")
    @PostMapping("/api/publications/{masterPubId}/sync-requests/{reqId}/accept")
    public ApiResponse<Map<String, Object>> acceptSync(
            @PathVariable @Positive Long masterPubId,
            @PathVariable @Positive Long reqId,
            @RequestParam(value = "force", defaultValue = "false") boolean force,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, masterPubId, AccessPermission.MANAGE_ACCESS);
        Map<String, Object> result = stewardshipService.acceptSyncRequest(masterPubId, reqId, subject, force);
        if (force) {
            auditLogService.record(subject.getUsername(), "BRANCH_FORCE_OVERWRITE",
                    "强制以支谱覆盖总谱（同步申请 #" + reqId + "）", masterPubId);
        }
        return ApiResponse.success("已采纳支谱更新", result);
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
