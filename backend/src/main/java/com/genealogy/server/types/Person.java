package com.genealogy.server.types;

import com.genealogy.server.util.DateTextParser;
import com.fasterxml.jackson.annotation.JsonAnyGetter;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.node.NullNode;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * 归源人物的类型化表示
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonDeserialize(using = PersonBuilder.Deserializer.class)
public record Person(
    String id,
    String name,
    String gender,      // "male" / "female" / "unknown"
    String birth,
    String death,
    Integer birthYear,
    Integer deathYear,
    String birthCalendar,
    String deathCalendar,
    Boolean deceased,
    String age,
    String titleName,
    String clan,
    String note,
    String highlightRole,
    Boolean isMountPoint,
    Long targetPublicationId,
    Long targetRootPersonId,
    String primaryParentFamilyId,
    Long dbId,
    String avatarUrl,
    MountPointTarget mountPointTarget,
    Long photoId,
    String photoBase64,
    @JsonIgnore PersonInput input,
    Long rowVersion
) {
    public Person {
        if (input == null) input = PersonInput.EMPTY;
    }

    public Person(String id, String name, String gender, String birth, String death,
                  Integer birthYear, Integer deathYear, String birthCalendar, String deathCalendar,
                  Boolean deceased, String age, String titleName, String clan, String note,
                  String highlightRole, Boolean isMountPoint, Long targetPublicationId,
                  Long targetRootPersonId, String primaryParentFamilyId) {
        this(id, name, gender, birth, death, birthYear, deathYear, birthCalendar, deathCalendar,
                deceased, age, titleName, clan, note, highlightRole, isMountPoint,
                targetPublicationId, targetRootPersonId, primaryParentFamilyId,
                null, null, null, null, null, PersonInput.EMPTY, null);
    }

    public static PersonBuilder builder() { return new PersonBuilder(); }
    public PersonBuilder toBuilder() { return new PersonBuilder(this); }
    public boolean hasField(String field) { return input.fields().contains(field); }

    /** Redacted and explicitly-null JSON properties remain present on the wire. */
    @JsonAnyGetter
    public Map<String, JsonNode> explicitNulls() {
        Map<String, JsonNode> result = new LinkedHashMap<>();
        input.nullFields().forEach(field -> result.put(field, NullNode.instance));
        return result;
    }
    public Person(
        String id,
        String name,
        String gender,
        String birth,
        String death,
        Boolean deceased,
        String age,
        String titleName,
        String clan,
        String note,
        String highlightRole,
        Boolean isMountPoint,
        Long targetPublicationId,
        Long targetRootPersonId
    ) {
        this(id, name, gender, birth, death, null, null, null, null,
             deceased, age, titleName, clan, note, highlightRole,
             isMountPoint, targetPublicationId, targetRootPersonId, null);
    }

    public Optional<Integer> resolvedBirthYear() {
        return birthYear != null ? Optional.of(birthYear) : DateTextParser.extractYear(birth);
    }

    public Optional<Integer> resolvedDeathYear() {
        return deathYear != null ? Optional.of(deathYear) : DateTextParser.extractYear(death);
    }

    public static Person fromMap(String id, Map<String, Object> map) {
        return PersonBuilder.fromJson(PayloadJson.tree(map)).id(id).build();
    }
    public Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", id);
        map.put("name", name);
        map.put("gender", gender);
        if (birth != null) map.put("birth", birth);
        if (death != null) map.put("death", death);
        if (birthYear != null) map.put("birthYear", birthYear);
        if (deathYear != null) map.put("deathYear", deathYear);
        if (birthCalendar != null) map.put("birthCalendar", birthCalendar);
        if (deathCalendar != null) map.put("deathCalendar", deathCalendar);
        if (deceased != null) map.put("deceased", deceased);
        if (age != null) map.put("age", age);
        if (titleName != null) map.put("titleName", titleName);
        if (clan != null) map.put("clan", clan);
        if (note != null) map.put("note", note);
        if (highlightRole != null) map.put("highlightRole", highlightRole);
        if (isMountPoint != null) map.put("isMountPoint", isMountPoint);
        if (targetPublicationId != null) map.put("targetPublicationId", targetPublicationId);
        if (targetRootPersonId != null) map.put("targetRootPersonId", targetRootPersonId);
        if (primaryParentFamilyId != null) map.put("primaryParentFamilyId", primaryParentFamilyId);
        if (dbId != null) map.put("dbId", dbId);
        if (avatarUrl != null) map.put("avatarUrl", avatarUrl);
        if (mountPointTarget != null) map.put("mountPointTarget", PayloadJson.legacyMap(mountPointTarget));
        if (photoId != null) map.put("photoId", photoId);
        if (photoBase64 != null) map.put("photoBase64", photoBase64);
        return map;
    }

}
