package com.genealogy.server.types;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 归源家庭单元的类型化表示
 */
public record FamilyUnit(
    String id,
    List<String> adults,
    List<String> children,
    String branchMode,   // "married-out" / "uxorilocal" / null
    Map<String, String> childRelations,
    Map<String, String> adultRelations
) {
    public FamilyUnit(String id, List<String> adults, List<String> children, String branchMode) {
        this(id, adults, children, branchMode, Map.of(), Map.of());
    }

    public FamilyUnit {
        if (adults == null) adults = new ArrayList<>();
        if (children == null) children = new ArrayList<>();
        if (childRelations == null) childRelations = new LinkedHashMap<>();
        if (adultRelations == null) adultRelations = new LinkedHashMap<>();
    }

    @SuppressWarnings("unchecked")
    public static FamilyUnit fromMap(String id, Map<String, Object> map) {
        List<String> adults = (List<String>) map.getOrDefault("adults", List.of());
        List<String> children = (List<String>) map.getOrDefault("children", List.of());
        String branchMode = (String) map.get("branchMode");
        Map<String, String> childRelations = toStringMap(map.get("childRelations"));
        Map<String, String> adultRelations = toStringMap(map.get("adultRelations"));
        return new FamilyUnit(id, new ArrayList<>(adults), new ArrayList<>(children), branchMode, childRelations, adultRelations);
    }

    public Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", id);
        map.put("adults", adults);
        map.put("children", children);
        if (branchMode != null) map.put("branchMode", branchMode);
        if (childRelations != null && !childRelations.isEmpty()) map.put("childRelations", childRelations);
        if (adultRelations != null && !adultRelations.isEmpty()) map.put("adultRelations", adultRelations);
        return map;
    }

    private static Map<String, String> toStringMap(Object raw) {
        Map<String, String> result = new LinkedHashMap<>();
        if (raw instanceof Map<?, ?> rawMap) {
            for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
                if (entry.getKey() != null && entry.getValue() != null) {
                    result.put(String.valueOf(entry.getKey()), String.valueOf(entry.getValue()));
                }
            }
        }
        return result;
    }
}
