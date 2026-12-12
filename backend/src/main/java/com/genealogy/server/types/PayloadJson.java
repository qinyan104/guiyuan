package com.genealogy.server.types;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;

/** Compatibility adapters for non-HTTP legacy import callers; never used inside the write pipeline. */
public final class PayloadJson {
    private static final ObjectMapper MAPPER = new ObjectMapper().findAndRegisterModules();

    private PayloadJson() {}

    public static JsonNode tree(Object value) {
        return MAPPER.valueToTree(value);
    }

    public static <T> T convert(Object value, Class<T> type) {
        return MAPPER.convertValue(value, type);
    }

    public static Map<String, Object> legacyMap(Object value) {
        return MAPPER.convertValue(value, new TypeReference<>() {});
    }

    public static JsonNode objectValue(JsonNode value) {
        if (value == null || value.isNull()) return null;
        if (!value.isObject()) throw new IllegalArgumentException("JSON object required");
        return value;
    }

    static Long longValue(JsonNode value) {
        if (value == null || value.isNull()) return null;
        if (value.isNumber()) return value.longValue();
        if (value.isTextual() && !value.textValue().isBlank()) {
            try { return Long.parseLong(value.textValue().trim()); }
            catch (NumberFormatException ignored) { return null; }
        }
        return null;
    }
}
