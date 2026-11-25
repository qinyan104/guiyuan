package com.genealogy.server.types;

import com.genealogy.server.util.DateTextParser;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * 归源人物的类型化表示
 */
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
    String primaryParentFamilyId
) {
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
        return new Person(
            id,
            (String) map.getOrDefault("name", "Unknown"),
            (String) map.getOrDefault("gender", "unknown"),
            (String) map.get("birth"),
            (String) map.get("death"),
            toInteger(map.get("birthYear")),
            toInteger(map.get("deathYear")),
            (String) map.get("birthCalendar"),
            (String) map.get("deathCalendar"),
            map.containsKey("deceased") ? (Boolean) map.get("deceased") : null,
            (String) map.get("age"),
            (String) map.get("titleName"),
            (String) map.get("clan"),
            (String) map.get("note"),
            (String) map.get("highlightRole"),
            map.containsKey("isMountPoint") ? (Boolean) map.get("isMountPoint") : null,
            toLong(map.get("targetPublicationId")),
            toLong(map.get("targetRootPersonId")),
            (String) map.get("primaryParentFamilyId")
        );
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
        return map;
    }

    private static Integer toInteger(Object value) {
        if (value == null) return null;
        if (value instanceof Number n) return n.intValue();
        if (value instanceof String s && !s.isBlank()) {
            try { return Integer.parseInt(s.trim()); } catch (NumberFormatException e) { return null; }
        }
        return null;
    }

    private static Long toLong(Object value) {
        if (value == null) return null;
        if (value instanceof Number n) return n.longValue();
        if (value instanceof String s && !s.isBlank()) {
            try { return Long.parseLong(s); } catch (NumberFormatException e) { return null; }
        }
        return null;
    }
}
