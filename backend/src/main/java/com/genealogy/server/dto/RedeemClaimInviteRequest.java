package com.genealogy.server.dto;

import jakarta.validation.constraints.Size;

public record RedeemClaimInviteRequest(
        @Size(max = 64, message = "认领码长度不能超过 64 个字符")
        String code
) {
}
