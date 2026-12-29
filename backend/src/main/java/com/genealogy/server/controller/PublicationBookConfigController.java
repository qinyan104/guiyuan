package com.genealogy.server.controller;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.dto.PublicationBookConfigRequest;
import com.genealogy.server.dto.PublicationBookConfigResponse;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.model.PublicationBookConfig;
import com.genealogy.server.repository.PublicationBookConfigRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/api/publications/{id}/book-config")
@Tag(name = "出版配置", description = "族谱出版导出规则与章节编排配置")
public class PublicationBookConfigController {

    private final PublicationBookConfigRepository repository;
    private final PublicationAuthorizationService authorizationService;
    private final CurrentUserResolver currentUserResolver;
    private final ObjectMapper objectMapper;

    public PublicationBookConfigController(
            PublicationBookConfigRepository repository,
            PublicationAuthorizationService authorizationService,
            CurrentUserResolver currentUserResolver,
            ObjectMapper objectMapper
    ) {
        this.repository = repository;
        this.authorizationService = authorizationService;
        this.currentUserResolver = currentUserResolver;
        this.objectMapper = objectMapper;
    }

    @Operation(summary = "获取出版导出配置")
    @GetMapping
    public ApiResponse<PublicationBookConfigResponse> get(
            @Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long id,
            HttpServletRequest request
    ) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.EXPORT_FULL);
        PublicationBookConfig existing = repository.findById(id).orElse(null);
        if (existing == null) {
            return ApiResponse.success(new PublicationBookConfigResponse(id, null, null));
        }
        return ApiResponse.success(new PublicationBookConfigResponse(
                existing.getPublicationId(),
                existing.getConfigJson(),
                existing.getUpdatedAt()
        ));
    }

    @Operation(summary = "保存出版导出配置")
    @PutMapping
    public ApiResponse<PublicationBookConfigResponse> save(
            @Parameter(description = "族谱ID") @PathVariable @Positive(message = "族谱 ID 必须为正数") Long id,
            @Valid @RequestBody PublicationBookConfigRequest body,
            HttpServletRequest request
    ) {
        UserSubject subject = currentUserResolver.requireSubject(request);
        authorizationService.require(subject, id, AccessPermission.EDIT);
        try {
            JsonNode parsed = objectMapper.readTree(body.getConfigJson());
            if (parsed == null || !parsed.isObject()) {
                throw new BadRequestException("出版配置必须是合法的 JSON 对象");
            }
        } catch (JsonProcessingException ex) {
            throw new BadRequestException("出版配置 JSON 格式无效");
        }

        PublicationBookConfig config = repository.findById(id).orElseGet(PublicationBookConfig::new);
        config.setPublicationId(id);
        config.setConfigJson(body.getConfigJson());
        config.setUpdatedBy(subject.getUserId());
        PublicationBookConfig saved = repository.save(config);

        return ApiResponse.success(new PublicationBookConfigResponse(
                saved.getPublicationId(),
                saved.getConfigJson(),
                saved.getUpdatedAt()
        ));
    }
}
