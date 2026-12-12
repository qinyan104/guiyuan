package com.genealogy.server.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record SubmitBranchSyncRequest(
        @NotNull(message = "masterPublicationId 不能为空")
        @Positive(message = "masterPublicationId 必须为正数")
        Long masterPublicationId,
        @Size(max = 64, message = "mountPersonId 长度不能超过 64 个字符")
        String mountPersonId,
        @Size(max = 500, message = "同步说明不能超过 500 个字符")
        String summary
) {
}
