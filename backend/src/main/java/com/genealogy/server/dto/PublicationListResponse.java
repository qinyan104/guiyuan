package com.genealogy.server.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.genealogy.server.types.PublicationInfo;
import java.time.LocalDateTime;

public record PublicationListResponse(Long id, Long revision, String title, String subtitle,
        LocalDateTime createdAt, LocalDateTime updatedAt, String accessRole,
        @JsonInclude(JsonInclude.Include.NON_NULL) String lastUpdatedBy,
        @JsonInclude(JsonInclude.Include.NON_NULL) String lastActivityAction,
        @JsonInclude(JsonInclude.Include.NON_NULL) PublicationInfo info,
        @JsonInclude(JsonInclude.Include.NON_NULL) String description) {
}
