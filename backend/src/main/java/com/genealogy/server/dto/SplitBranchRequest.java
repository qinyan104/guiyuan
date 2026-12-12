package com.genealogy.server.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record SplitBranchRequest(
        @NotBlank(message = "rootPersonId 不能为空")
        @Size(max = 64, message = "rootPersonId 长度不能超过 64 个字符")
        String rootPersonId,
        @Size(max = 100, message = "支谱标题不能超过 100 个字符")
        String branchTitle,
        @Positive(message = "stewardUserId 必须为正数")
        Long stewardUserId
) {
}
