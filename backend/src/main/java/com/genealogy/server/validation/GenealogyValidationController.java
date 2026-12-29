package com.genealogy.server.validation;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationViewProjector;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Positive;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 智能校验 REST 端点
 */
@Validated
@RestController
@RequestMapping("/api/publications/{pubId}/validation")
@Tag(name = "校验", description = "族谱数据质量校验")
public class GenealogyValidationController {

    private final GenealogyValidationEngine engine;
    private final CurrentUserResolver currentUserResolver;
    private final PublicationAuthorizationService authorizationService;
    private final PublicationViewProjector viewProjector;

    public GenealogyValidationController(GenealogyValidationEngine engine,
                                          CurrentUserResolver currentUserResolver,
                                          PublicationAuthorizationService authorizationService,
                                          PublicationViewProjector viewProjector) {
        this.engine = engine;
        this.currentUserResolver = currentUserResolver;
        this.authorizationService = authorizationService;
        this.viewProjector = viewProjector;
    }

    /**
     * 全量校验
     * GET /api/publications/{pubId}/validation
     */
    @Operation(summary = "全量校验", description = "运行所有校验规则，返回校验发现列表")
    @GetMapping
    public ApiResponse<List<ValidationFinding>> validate(
            @Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.READ_REDACTED);
        return ApiResponse.success(visibleFindings(subject, pubId, engine.validate(pubId)));
    }

    /**
     * 校验统计摘要
     * GET /api/publications/{pubId}/validation/summary
     */
    @Operation(summary = "校验摘要", description = "返回校验问题的数量统计")
    @GetMapping("/summary")
    public ApiResponse<Map<String, Object>> summary(
            @Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.READ_REDACTED);
        return ApiResponse.success(engine.getSummary(pubId));
    }

    /**
     * 实时校验（单人）
     * GET /api/publications/{pubId}/validation/person/{personId}
     */
    @Operation(summary = "单人校验", description = "只运行与指定人物相关的校验规则")
    @GetMapping("/person/{personId}")
    public ApiResponse<List<ValidationFinding>> validatePerson(
            @Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            @Parameter(description = "人物ID") @PathVariable String personId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.READ_REDACTED);
        return ApiResponse.success(visibleFindings(subject, pubId, engine.validatePerson(pubId, personId)));
    }

    /**
     * 规则列表
     * GET /api/publications/{pubId}/validation/rules
     */
    @Operation(summary = "规则列表", description = "返回所有已注册的校验规则")
    @GetMapping("/rules")
    public ApiResponse<List<Map<String, Object>>> listRules(
            @Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long pubId,
            HttpServletRequest request) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, pubId, AccessPermission.READ_REDACTED);
        return ApiResponse.success(engine.listRules());
    }

    /**
     * 校验消息是自然语言（如「2027-05-01 出生，日期晚于当前时间」），会内嵌在世者的
     * 生卒年与亲属姓名；VIEWER 查看族谱详情时走同一份脱敏配置，这里不能绕过。
     * 只要该只读成员的配置对在世者隐藏 dates 或 note，就把消息换成不含数据的通用描述，
     * 保留 ruleId / severity / personId 以便前端仍能定位问题人物。
     */
    private List<ValidationFinding> visibleFindings(UserSubject subject, Long pubId, List<ValidationFinding> findings) {
        Optional<PublicationAccess> access = authorizationService.getAccess(subject.getUserId(), pubId);
        if (access.isEmpty() || !"VIEWER".equals(access.get().getRole())
                || !viewProjector.hidesLivingDetails(access.get().getRedactionProfile())) {
            return findings;
        }
        return findings.stream()
                .map(finding -> new ValidationFinding(finding.severity(), finding.ruleId(),
                        finding.personId(), finding.familyId(),
                        "校验规则 " + finding.ruleId() + " 未通过（详细描述对只读成员隐藏）", null))
                .toList();
    }
}
