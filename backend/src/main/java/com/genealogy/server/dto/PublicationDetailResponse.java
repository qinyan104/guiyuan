package com.genealogy.server.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import com.genealogy.server.types.PublicationData;

public record PublicationDetailResponse(Long id, Long revision, PublicationData publication, JsonNode settings,
                                        @JsonInclude(JsonInclude.Include.NON_NULL) String accessRole) {
    public PublicationDetailResponse(Long id, Long revision, PublicationData publication, JsonNode settings) {
        this(id, revision, publication, settings, null);
    }

    public PublicationDetailResponse withAccessRole(String role) {
        return new PublicationDetailResponse(id, revision, publication, settings, role);
    }

    public PublicationDetailResponse withPublication(PublicationData document) {
        return new PublicationDetailResponse(id, revision, document, settings, accessRole);
    }
}
