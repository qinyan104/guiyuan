package com.genealogy.server.dto;

import java.time.LocalDateTime;

public record PublicationBookConfigResponse(
        Long publicationId,
        String configJson,
        LocalDateTime updatedAt
) {
}
