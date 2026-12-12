package com.genealogy.server.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record SubmitClaimRequest(
        @NotNull(message = "无效的 personDbId")
        @Positive(message = "无效的 personDbId")
        Long personDbId,
        @Size(max = 500, message = "核验说明不能超过 500 个字符")
        String verifyNote
) {
}
