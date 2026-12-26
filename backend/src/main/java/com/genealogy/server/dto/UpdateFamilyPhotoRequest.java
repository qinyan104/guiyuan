package com.genealogy.server.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record UpdateFamilyPhotoRequest(
        @Size(max = 160, message = "标题不能超过 160 字")
        String title,
        @Min(value = 1, message = "拍摄年份无效")
        @Max(value = 2100, message = "拍摄年份无效")
        Integer takenYear,
        @Size(max = 64, message = "拍摄日期不能超过 64 字")
        String takenDate,
        @Size(max = 160, message = "拍摄地点不能超过 160 字")
        String location,
        @Size(max = 4000, message = "故事说明不能超过 4000 字")
        String story
) {}
