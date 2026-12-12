package com.genealogy.server.types;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.dto.PublicationPatchRequest;
import com.genealogy.server.dto.PublicationSnapshot;
import com.genealogy.server.dto.PublicationDetailResponse;
import com.genealogy.server.dto.RevisionResponse;
import com.genealogy.server.service.DataValidationService;
import com.genealogy.server.service.PublicationViewProjector;
import com.genealogy.server.exception.BadRequestException;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.Arguments;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PublicationPayloadJsonTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void patchAcceptsPartialEntitiesAndUnknownFieldsWithoutLosingAvatarPresence() throws Exception {
        PublicationPatchRequest request = mapper.readValue("""
                {"revision":0,"people":{"p1":{"note":"局部","future":true},"p2":{"avatarUrl":null}},
                 "families":{"f1":{"children":["p1"],"future":"ok"}}}
                """, PublicationPatchRequest.class);
        assertThat(request.getPeople().get("p1").name()).isEqualTo("Unknown");
        assertThat(request.getPeople().get("p1").hasField("avatarUrl")).isFalse();
        assertThat(request.getPeople().get("p2").hasField("avatarUrl")).isTrue();
        assertThat(request.getPeople().get("p2").avatarUrl()).isNull();
        assertThat(request.getFamilies().get("f1").adults()).isEmpty();
        assertThat(request.getFamilies().get("f1").children()).containsExactly("p1");
    }

    @Test
    void mountTargetAcceptsHistoricalAliasesAndNumericStrings() throws Exception {
        for (String alias : new String[]{"rootPersonId", "targetRootPersonId", "personId"}) {
            Person person = mapper.readValue("{\"isMountPoint\":true,\"mountPointTarget\":{\"publicationId\":\"7\",\""
                    + alias + "\":\"42\"}}", Person.class);
            assertThat(person.mountPointTarget().publicationId()).isEqualTo(7L);
            assertThat(person.mountPointTarget().rootPersonId()).isEqualTo(42L);
        }
    }

    @Test
    void infoPreservesHistoricalExtensionsAndExplicitNulls() throws Exception {
        String json = "{\"description\":\"简介\",\"hallName\":null,\"custom\":{\"enabled\":true}}";
        PublicationInfo info = mapper.readValue(json, PublicationInfo.class);
        assertThat(info.description()).isEqualTo("简介");
        assertThat(mapper.readTree(mapper.writeValueAsString(info))).isEqualTo(mapper.readTree(json));
    }

    @Test
    void snapshotsAndPatchesPreserveOpaqueSettingsAndInfo() throws Exception {
        String json = """
                {"revision":0,"publication":{"people":{},"families":{}},
                 "settings":{"future":{"enabled":true,"values":[1,null,"字"]}},
                 "info":{"description":"简介","hallName":null,"future":["保留",3]}}
                """;
        var source = mapper.readTree(json);
        var snapshot = mapper.readValue(json, PublicationSnapshot.class);
        var patchJson = (com.fasterxml.jackson.databind.node.ObjectNode) source.deepCopy();
        patchJson.remove("publication");
        var patch = mapper.treeToValue(patchJson, PublicationPatchRequest.class);
        assertThat(snapshot.getSettings()).isEqualTo(source.get("settings"));
        assertThat(patch.getSettings()).isEqualTo(source.get("settings"));
        com.fasterxml.jackson.databind.JsonNode snapshotInfo = mapper.valueToTree(snapshot.getInfo());
        com.fasterxml.jackson.databind.JsonNode patchInfo = mapper.valueToTree(patch.getInfo());
        assertThat(snapshotInfo).isEqualTo(source.get("info"));
        assertThat(patchInfo).isEqualTo(source.get("info"));
    }

    @ParameterizedTest
    @MethodSource("legacyValidationFailures")
    void structuredInputKeepsValidationMessages(String field, Object value, String message) {
        Person person = Person.fromMap("p1", Map.of(field, value));
        assertThatThrownBy(() -> {
            DataValidationService.validatePersonDates(person);
            DataValidationService.validatePersonLifeStatus(person);
        }).isInstanceOf(BadRequestException.class).hasMessage(message);
    }

    static Stream<Arguments> legacyValidationFailures() {
        return Stream.of(
                Arguments.of("birthYear", "bad", "年份格式无效: bad"),
                Arguments.of("birthYear", 100000, "年份数值超出有效范围"),
                Arguments.of("deathYear", "bad", "年份格式无效: bad"),
                Arguments.of("deathYear", 100000, "年份数值超出有效范围"),
                Arguments.of("deceased", "false", "deceased 必须是布尔值"));
    }

    @Test
    void detailAndRedactionKeepJsonKeysAndExplicitNulls() throws Exception {
        Person person = Person.builder().id("p1").name("张三").gender("male")
                .birth("1990").note("私密备注").avatarUrl("/api/photos/7").build();
        var data = new PublicationData("族谱", "", "", Map.of("p1", person), Map.of(), null, null, null);
        var response = new PublicationDetailResponse(7L, 3L, data, mapper.createObjectNode(), null);
        var normal = mapper.readTree(mapper.writeValueAsString(response));
        assertThat(normal.properties()).extracting(Map.Entry::getKey)
                .containsExactlyInAnyOrder("id", "revision", "publication", "settings");
        assertThat(normal.get("publication").properties()).extracting(Map.Entry::getKey)
                .containsExactlyInAnyOrder("title", "subtitle", "focusFamilyId", "people", "families");
        var redacted = new PublicationViewProjector(mapper).projectRedacted(response, "{\"photo\":\"ALL\"}", null);
        var personJson = mapper.readTree(mapper.writeValueAsString(redacted)).at("/publication/people/p1");
        for (String field : new String[]{"birth", "death", "birthYear", "deathYear", "birthCalendar",
                "deathCalendar", "age", "note", "photoId", "avatarUrl", "photoBase64"}) {
            assertThat(personJson.has(field)).as(field).isTrue();
            assertThat(personJson.get(field).isNull()).as(field).isTrue();
        }
        assertThat(personJson.has("input")).isFalse();
        assertThat(mapper.readTree(mapper.writeValueAsString(new RevisionResponse(4L))))
                .isEqualTo(mapper.readTree("{\"newRevision\":4}"));
    }

    @Test
    void ordinaryPersonOmitsAbsentFieldsWhileRedactionCanEmitNulls() throws Exception {
        Person person = Person.builder().id("p1").name("张三").gender("male").build();
        assertThat(mapper.readTree(mapper.writeValueAsString(person)).has("birth")).isFalse();
        Person redacted = person.toBuilder().birth(null).note(null).nullField("photoId").build();
        var json = mapper.readTree(mapper.writeValueAsString(redacted));
        assertThat(json.has("birth")).isTrue();
        assertThat(json.get("birth").isNull()).isTrue();
        assertThat(json.get("photoId").isNull()).isTrue();
        assertThat(json.has("input")).isFalse();
    }
}
