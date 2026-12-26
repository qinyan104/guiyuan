package com.genealogy.server.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record FamilyPhotoTagRequest(
        @NotBlank(message = "人物 ID 不能为空")
        @Size(max = 100, message = "人物 ID 过长")
        String personId,
        @NotBlank(message = "人物姓名不能为空")
        @Size(max = 120, message = "人物姓名过长")
        String personName,
        @NotNull(message = "横坐标不能为空")
        @DecimalMin(value = "0.0", message = "横坐标必须在 0~100 之间")
        @DecimalMax(value = "100.0", message = "横坐标必须在 0~100 之间")
        Double posX,
        @NotNull(message = "纵坐标不能为空")
        @DecimalMin(value = "0.0", message = "纵坐标必须在 0~100 之间")
        @DecimalMax(value = "100.0", message = "纵坐标必须在 0~100 之间")
        Double posY
) {}
