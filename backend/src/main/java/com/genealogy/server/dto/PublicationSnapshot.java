package com.genealogy.server.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import com.fasterxml.jackson.databind.JsonNode;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.types.PublicationInfo;
import com.genealogy.server.types.PayloadJson;

public class PublicationSnapshot {
    @Size(max = 200, message = "族谱标题不能超过 200 个字符")
    private String title;
    @Size(max = 500, message = "族谱副标题不能超过 500 个字符")
    private String subtitle;
    @Min(value = 0, message = "版本号不能小于 0")
    private Long revision;
    private PublicationData publication;
    private JsonNode settings;
    private PublicationInfo info;

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getSubtitle() { return subtitle; }
    public void setSubtitle(String subtitle) { this.subtitle = subtitle; }
    public Long getRevision() { return revision; }
    public void setRevision(Long revision) { this.revision = revision; }
    public PublicationData getPublication() { return publication; }
    public void setPublication(PublicationData publication) { this.publication = publication; }
    public JsonNode getSettings() { return settings; }
    public void setSettings(JsonNode settings) { this.settings = PayloadJson.objectValue(settings); }
    public PublicationInfo getInfo() { return info; }
    public void setInfo(PublicationInfo info) { this.info = info; }
}
