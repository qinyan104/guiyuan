package com.genealogy.server.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class PublicationBookConfigRequest {

    @NotBlank(message = "出版配置不能为空")
    @Size(max = 200_000, message = "出版配置内容过长")
    private String configJson;

    public String getConfigJson() {
        return configJson;
    }

    public void setConfigJson(String configJson) {
        this.configJson = configJson;
    }
}
