package com.genealogy.server.types;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 归源家庭单元的类型化表示
 */
@com.fasterxml.jackson.databind.annotation.JsonDeserialize(using = FamilyUnitDeserializer.class)
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
public record FamilyUnit(
    String id,
    List<String> adults,
    List<String> children,
    String branchMode,   // "married-out" / "uxorilocal" / null
    @JsonInclude(JsonInclude.Include.NON_EMPTY) Map<String, String> childRelations,
    @JsonInclude(JsonInclude.Include.NON_EMPTY) Map<String, String> adultRelations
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

    public static FamilyUnit fromMap(String id, Map<String, Object> map) {
        FamilyUnit family = PayloadJson.convert(map, FamilyUnit.class);
        return new FamilyUnit(id, family.adults(), family.children(), family.branchMode(),
                family.childRelations(), family.adultRelations());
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

}
