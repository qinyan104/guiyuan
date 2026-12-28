package com.genealogy.server.gedcom;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** GEDCOM 解析中间态数据结构。 */
public final class GedcomRecord {

    private GedcomRecord() {}

    /** HEAD 中归源的族谱元数据。 */
    public record GedcomHeader(String title, String subtitle, String hallName,
                               String ancestralOrigin, String familyMotto,
                               String description, String revisionNotes,
                               String focusFamilyId) {}

    public record ParseResult(
        List<GedcomPerson> persons,
        List<GedcomFamily> families,
        List<String> warnings,
        GedcomHeader header
    ) {
        public ParseResult {
            if (persons == null) persons = new ArrayList<>();
            if (families == null) families = new ArrayList<>();
            if (warnings == null) warnings = new ArrayList<>();
            if (header == null) header = new GedcomHeader(null, null, null, null, null, null, null, null);
        }

        public ParseResult(List<GedcomPerson> persons, List<GedcomFamily> families, List<String> warnings) {
            this(persons, families, warnings, null);
        }

        public ParseResult() {
            this(new ArrayList<>(), new ArrayList<>(), new ArrayList<>(), null);
        }
    }

    public record GedcomPerson(
        String id,
        String name,
        String sex,
        String birthDate,
        String birthPlace,
        String deathDate,
        String deathPlace,
        boolean deceased,
        String note,
        String titleName,
        String clan,
        List<String> familySpouseIds,
        List<String> familyChildIds,
        String birthCalendar,
        String deathCalendar,
        Map<String, String> familyChildRelations,
        String primaryParentFamilyId,
        Map<String, String> customTags
    ) {
        public GedcomPerson {
            if (familySpouseIds == null) familySpouseIds = new ArrayList<>();
            if (familyChildIds == null) familyChildIds = new ArrayList<>();
            if (familyChildRelations == null) familyChildRelations = new LinkedHashMap<>();
            if (customTags == null) customTags = new LinkedHashMap<>();
        }

        /** 不带自定义标签的构造（第三方 GEDCOM 与既有调用方使用）。 */
        public GedcomPerson(String id, String name, String sex, String birthDate, String birthPlace,
                            String deathDate, String deathPlace, boolean deceased, String note,
                            String titleName, String clan, List<String> familySpouseIds,
                            List<String> familyChildIds, String birthCalendar, String deathCalendar,
                            Map<String, String> familyChildRelations, String primaryParentFamilyId) {
            this(id, name, sex, birthDate, birthPlace, deathDate, deathPlace, deceased, note, titleName,
                    clan, familySpouseIds, familyChildIds, birthCalendar, deathCalendar,
                    familyChildRelations, primaryParentFamilyId, new LinkedHashMap<>());
        }
    }

    public record GedcomFamily(
        String id,
        String husbandId,
        String wifeId,
        List<String> childrenIds,
        String note,
        List<String> adultIds,
        String branchMode,
        Map<String, String> adultRelations,
        Map<String, String> childRelations
    ) {
        public GedcomFamily {
            if (childrenIds == null) childrenIds = new ArrayList<>();
            if (adultIds == null) adultIds = new ArrayList<>();
            if (adultRelations == null) adultRelations = new LinkedHashMap<>();
            if (childRelations == null) childRelations = new LinkedHashMap<>();
        }
    }

    public static class HeaderBuilder {
        String title;
        String subtitle;
        String hallName;
        String ancestralOrigin;
        String familyMotto;
        String description;
        String revisionNotes;
        String focusFamilyId;

        public GedcomHeader build() {
            return new GedcomHeader(title, subtitle, hallName, ancestralOrigin,
                    familyMotto, description, revisionNotes, focusFamilyId);
        }
    }

    public static class PersonBuilder {
        String id;
        String name;
        String sex = "U";
        String birthDate;
        String birthPlace;
        String deathDate;
        String deathPlace;
        String birthCalendar;
        String deathCalendar;
        boolean deceased;
        String note;
        StringBuilder noteBuilder;
        String titleName;
        String clan;
        String currentChildFamilyId;
        String primaryParentFamilyId;
        final List<String> familySpouseIds = new ArrayList<>();
        final List<String> familyChildIds = new ArrayList<>();
        final Map<String, String> familyChildRelations = new LinkedHashMap<>();
        /** GEDCOM 允许的 `_` 前缀自定义标签，用于承载标准标签表达不了的归源字段。 */
        final Map<String, String> customTags = new LinkedHashMap<>();

        public GedcomPerson build() {
            if (noteBuilder != null) note = noteBuilder.toString();
            return new GedcomPerson(id, name, sex, birthDate, birthPlace,
                deathDate, deathPlace, deceased, note, titleName, clan,
                familySpouseIds, familyChildIds, birthCalendar, deathCalendar,
                familyChildRelations, primaryParentFamilyId, customTags);
        }
    }

    public static class FamilyBuilder {
        String id;
        String husbandId;
        String wifeId;
        String lastAdultId;
        String branchMode;
        final List<String> adultIds = new ArrayList<>();
        final List<String> childrenIds = new ArrayList<>();
        final Map<String, String> adultRelations = new LinkedHashMap<>();
        final Map<String, String> childRelations = new LinkedHashMap<>();
        String note;
        StringBuilder noteBuilder;

        public GedcomFamily build() {
            if (noteBuilder != null) note = noteBuilder.toString();
            return new GedcomFamily(id, husbandId, wifeId, childrenIds, note,
                    adultIds, branchMode, adultRelations, childRelations);
        }
    }
}
