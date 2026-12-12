package com.genealogy.server.types;

import com.fasterxml.jackson.annotation.JsonValue;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** Known metadata is typed; historical extension properties round-trip unchanged. */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PublicationInfo(
        String description, String ancestralOrigin, String hallName, String familyMotto, String revisionNotes,
        @JsonIgnore Map<String, JsonNode> extensions) {
    // Preserve stored JSON null separately from an absent SQL value when reading legacy rows.
    private static final PublicationInfo JSON_NULL = new PublicationInfo(null, null, null, null, null, Map.of());

    public static PublicationInfo jsonNull() { return JSON_NULL; }

    private static final Set<String> TEXT_FIELDS = Set.of(
            "description", "ancestralOrigin", "hallName", "familyMotto", "revisionNotes");

    public PublicationInfo {
        extensions = extensions == null ? Map.of() : new LinkedHashMap<>(extensions);
    }

    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    public static PublicationInfo fromJson(JsonNode node) {
        if (node == null || node.isNull()) return null;
        if (!node.isObject()) throw new IllegalArgumentException("族谱信息必须是对象");
        Map<String, JsonNode> extensions = new LinkedHashMap<>();
        node.fields().forEachRemaining(entry -> {
            if (!TEXT_FIELDS.contains(entry.getKey()) || !entry.getValue().isTextual()) {
                extensions.put(entry.getKey(), entry.getValue());
            }
        });
        return new PublicationInfo(text(node, "description"), text(node, "ancestralOrigin"),
                text(node, "hallName"), text(node, "familyMotto"), text(node, "revisionNotes"), extensions);
    }

    private static String text(JsonNode node, String field) {
        return node.path(field).isTextual() ? node.get(field).textValue() : null;
    }

    @JsonValue
    public JsonNode jsonValue() {
        if (this == JSON_NULL) return com.fasterxml.jackson.databind.node.NullNode.instance;
        var node = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
        if (description != null) node.put("description", description);
        if (ancestralOrigin != null) node.put("ancestralOrigin", ancestralOrigin);
        if (hallName != null) node.put("hallName", hallName);
        if (familyMotto != null) node.put("familyMotto", familyMotto);
        if (revisionNotes != null) node.put("revisionNotes", revisionNotes);
        node.setAll(extensions);
        return node;
    }
}
