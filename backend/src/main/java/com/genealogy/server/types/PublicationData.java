package com.genealogy.server.types;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import java.util.LinkedHashMap;

/**
 * 归源族谱数据的类型化表示（用于 GEDCOM 导入/导出等场景）
 * 与前端 TypeScript PublicationData 对应
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PublicationData(
    String title,
    String subtitle,
    String focusFamilyId,
    Map<String, Person> people,
    Map<String, FamilyUnit> families,
    PublicationInfo info,
    JsonNode settings,
    Long revision
) {
    public PublicationData(String title, String subtitle, String focusFamilyId,
                           Map<String, Person> people, Map<String, FamilyUnit> families,
                           Map<String, Object> info) {
        this(title, subtitle, focusFamilyId, people == null ? new LinkedHashMap<>() : people,
                families == null ? new LinkedHashMap<>() : families,
                PublicationInfo.fromJson(PayloadJson.tree(info)), null, null);
    }

    public PublicationData withEntities(Map<String, Person> people, Map<String, FamilyUnit> families) {
        return new PublicationData(title, subtitle, focusFamilyId, people, families, info, settings, revision);
    }

    public PublicationData withInfo(PublicationInfo info) {
        return new PublicationData(title, subtitle, focusFamilyId, people, families, info, settings, revision);
    }

    /** Adapter retained for GEDCOM and legacy import callers. */
    public static PublicationData fromMap(Map<String, Object> map) {
        PublicationData data = PayloadJson.convert(map, PublicationData.class);
        Map<String, Person> people = data.people() == null ? new LinkedHashMap<>() : data.people();
        Map<String, FamilyUnit> families = data.families() == null ? new LinkedHashMap<>() : data.families();
        people.replaceAll((id, person) -> person == null ? null : person.toBuilder().id(id).build());
        families.replaceAll((id, family) -> family == null ? null
                : new FamilyUnit(id, family.adults(), family.children(), family.branchMode(),
                        family.childRelations(), family.adultRelations()));
        return new PublicationData(map.containsKey("title") ? data.title() : "未命名族谱",
                map.containsKey("subtitle") ? data.subtitle() : "",
                map.containsKey("focusFamilyId") ? data.focusFamilyId() : "",
                people, families, data.info(), data.settings(), data.revision());
    }

    /**
     * 转换为 Map<String, Object>（兼容现有 API）
     */
    public Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("title", title);
        map.put("subtitle", subtitle);
        map.put("focusFamilyId", focusFamilyId);

        Map<String, Object> peopleMap = new LinkedHashMap<>();
        for (var entry : people.entrySet()) {
            peopleMap.put(entry.getKey(), entry.getValue().toMap());
        }
        map.put("people", peopleMap);

        Map<String, Object> familiesMap = new LinkedHashMap<>();
        for (var entry : families.entrySet()) {
            familiesMap.put(entry.getKey(), entry.getValue().toMap());
        }
        map.put("families", familiesMap);

        if (info != null) map.put("info", PayloadJson.legacyMap(info));
        if (settings != null) map.put("settings", PayloadJson.legacyMap(settings));
        if (revision != null) map.put("revision", revision);
        return map;
    }
}
