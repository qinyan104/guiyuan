package com.genealogy.server.dto;

import java.time.LocalDateTime;

public record PublicationHistoryResponse(Long id, String username, String action, String detail,
                                         LocalDateTime createdAt) {
}
