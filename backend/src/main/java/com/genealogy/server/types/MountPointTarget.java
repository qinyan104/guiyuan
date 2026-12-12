package com.genealogy.server.types;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;

@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
public record MountPointTarget(Long publicationId, String publicationTitle, Long rootPersonId,
                               String rootPersonName, MountSummary mountSummary) {
    public MountPointTarget(Long publicationId, Long rootPersonId) {
        this(publicationId, null, rootPersonId, null, null);
    }

    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    public static MountPointTarget fromJson(JsonNode node) {
        if (node == null || !node.isObject()) return null;
        Long root = PayloadJson.longValue(node.get("rootPersonId"));
        if (root == null) root = PayloadJson.longValue(node.get("targetRootPersonId"));
        if (root == null) root = PayloadJson.longValue(node.get("personId"));
        return new MountPointTarget(PayloadJson.longValue(node.get("publicationId")),
                node.path("publicationTitle").isTextual() ? node.get("publicationTitle").textValue() : null,
                root, node.path("rootPersonName").isTextual() ? node.get("rootPersonName").textValue() : null,
                node.path("mountSummary").isObject()
                        ? PayloadJson.convert(node.get("mountSummary"), MountSummary.class) : null);
    }
}
