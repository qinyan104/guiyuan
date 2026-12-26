package com.genealogy.server.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PublicationViewProjectorTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private final PublicationViewProjector projector = new PublicationViewProjector(mapper);

    @Test
    void historyDetailMasksPersonNameAndNameChangeValues() throws Exception {
        String detail = "[{\"personName\":\"张三\",\"changes\":[{\"field\":\"name\",\"old\":\"张三\",\"new\":\"张四\"}]}]";

        JsonNode result = mapper.readTree(projector.projectHistoryDetail(detail, "{\"name\":\"MASK\"}"));

        assertEquals("张*", result.get(0).path("personName").asText());
        assertEquals("已隐藏", result.get(0).path("changes").get(0).path("old").asText());
        assertEquals("已隐藏", result.get(0).path("changes").get(0).path("new").asText());
    }

    @Test
    void historyDetailHidesDeceasedChangeWhenDatesAreLiving() throws Exception {
        String detail = "[{\"personName\":\"张三\",\"changes\":[{\"field\":\"deceased\",\"old\":false,\"new\":true}]}]";

        JsonNode result = mapper.readTree(projector.projectHistoryDetail(detail, "{\"dates\":\"LIVING\"}"));

        assertEquals("已隐藏", result.get(0).path("changes").get(0).path("old").asText());
        assertEquals("已隐藏", result.get(0).path("changes").get(0).path("new").asText());
    }
}
