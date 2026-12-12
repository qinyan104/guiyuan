package com.genealogy.server.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.JsonNode;

/** Preserve the historic loose expiry input and boolean-only export flag at the HTTP boundary. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ShareLinkRequest(JsonNode allowExport, JsonNode expiresInDays, JsonNode redactionProfile) {
    public boolean allowsExport() {
        return allowExport != null && allowExport.isBoolean() && allowExport.booleanValue();
    }

    public int resolvedExpiresInDays() {
        Integer days = null;
        if (expiresInDays != null && expiresInDays.isNumber()) days = expiresInDays.intValue();
        else if (expiresInDays != null && expiresInDays.isTextual() && !expiresInDays.textValue().isBlank()) {
            try { days = Integer.parseInt(expiresInDays.textValue().trim()); }
            catch (NumberFormatException ignored) { /* same legacy default */ }
        }
        return days != null && days >= 1 && days <= 365 ? days : 30;
    }
}
