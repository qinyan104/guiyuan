package com.genealogy.server.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record CreateClaimInviteRequest(
        @NotNull(message = "无效的 personDbId")
        @Positive(message = "无效的 personDbId")
        Long personDbId
) {
}
