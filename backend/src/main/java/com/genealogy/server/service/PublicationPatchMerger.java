package com.genealogy.server.service;

import com.genealogy.server.dto.PublicationPatchRequest;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 把「数据库当前状态 + 增量补丁」合并成一份与整份保存同构的文档视图。
 *
 * <p>增量写的核心难点在于校验：只带一份子集的补丁无法独立通过引用完整性、
 * 主父母家庭与环状世系校验。这里先把既有实体还原成文档形态，再叠加补丁与删除，
 * 于是可以直接复用 {@link PublicationPersonWriter#validatePublicationData}，
 * 让整份保存与增量保存共享同一套一致性规则。
 */
final class PublicationPatchMerger {

    private PublicationPatchMerger() {
    }

    static Map<Long, List<FamilyMember>> groupByFamily(List<FamilyMember> members) {
        Map<Long, List<FamilyMember>> grouped = new HashMap<>();
        for (FamilyMember member : members) {
            grouped.computeIfAbsent(member.getFamilyDbId(), ignored -> new ArrayList<>()).add(member);
        }
        return grouped;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> merge(List<Person> existingPersons,
                                     List<Family> existingFamilies,
                                     Map<Long, List<FamilyMember>> membersByFamilyDbId,
                                     PublicationPatchRequest patch) {
        Map<String, Object> people = new LinkedHashMap<>();
        for (Person person : existingPersons) {
            people.put(person.getPersonId(), toDocumentPerson(person));
        }
        for (String personId : patch.getDeletedPersonIds()) {
            people.remove(personId);
        }
        for (Map.Entry<String, Object> entry : patch.getPeople().entrySet()) {
            if (isFederated(entry.getKey()) || !(entry.getValue() instanceof Map<?, ?>)) {
                continue;
            }
            people.put(entry.getKey(), entry.getValue());
        }

        Map<String, Object> families = new LinkedHashMap<>();
        Map<Long, String> dbIdToPersonId = new HashMap<>();
        for (Person person : existingPersons) {
            dbIdToPersonId.put(person.getId(), person.getPersonId());
        }
        for (Family family : existingFamilies) {
            families.put(family.getFamilyId(), toDocumentFamily(
                    family, membersByFamilyDbId.getOrDefault(family.getId(), List.of()), dbIdToPersonId));
        }
        for (String familyId : patch.getDeletedFamilyIds()) {
            families.remove(familyId);
        }
        for (Map.Entry<String, Object> entry : patch.getFamilies().entrySet()) {
            if (isFederated(entry.getKey()) || !(entry.getValue() instanceof Map<?, ?>)) {
                continue;
            }
            families.put(entry.getKey(), entry.getValue());
        }

        Map<String, Object> merged = new LinkedHashMap<>();
        merged.put("people", people);
        merged.put("families", families);
        pruneDeletedPersons(families, patch.getDeletedPersonIds());
        return merged;
    }

    /**
     * 把已删除的人物从所有家庭成员列表中剔除。
     *
     * <p>客户端删除人物时通常也会把该人物从家庭里移除，但增量接口不应依赖这一点：
     * 只带 deletedPersonIds 的补丁同样要合并出一致视图，否则引用完整性校验会直接拒绝保存。
     */
    private static void pruneDeletedPersons(Map<String, Object> families, List<String> deletedPersonIds) {
        if (deletedPersonIds == null || deletedPersonIds.isEmpty()) {
            return;
        }
        Set<String> removed = new HashSet<>(deletedPersonIds);
        for (Object value : families.values()) {
            if (!(value instanceof Map<?, ?>)) {
                continue;
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> family = (Map<String, Object>) value;
            pruneIdList(family, "adults", removed);
            pruneIdList(family, "children", removed);
            pruneRelationMap(family, "adultRelations", removed);
            pruneRelationMap(family, "childRelations", removed);
        }
    }

    private static void pruneIdList(Map<String, Object> family, String key, Set<String> removed) {
        Object raw = family.get(key);
        if (!(raw instanceof List<?> list) || list.isEmpty()) {
            return;
        }
        List<Object> kept = new ArrayList<>(list.size());
        boolean changed = false;
        for (Object id : list) {
            if (id != null && removed.contains(String.valueOf(id))) {
                changed = true;
                continue;
            }
            kept.add(id);
        }
        if (changed) {
            family.put(key, kept);
        }
    }

    private static void pruneRelationMap(Map<String, Object> family, String key, Set<String> removed) {
        Object raw = family.get(key);
        if (!(raw instanceof Map<?, ?> relations) || relations.isEmpty()) {
            return;
        }
        Map<String, Object> kept = new LinkedHashMap<>();
        boolean changed = false;
        for (Map.Entry<?, ?> entry : relations.entrySet()) {
            String relationKey = String.valueOf(entry.getKey());
            if (removed.contains(relationKey)) {
                changed = true;
                continue;
            }
            kept.put(relationKey, entry.getValue());
        }
        if (changed) {
            family.put(key, kept);
        }
    }

    static Map<String, Object> toDocumentPerson(Person person) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", person.getPersonId());
        data.put("name", person.getName());
        data.put("gender", person.getGender());
        data.put("birth", person.getBirth());
        data.put("death", person.getDeath());
        data.put("birthYear", person.getBirthYear());
        data.put("deathYear", person.getDeathYear());
        data.put("birthCalendar", person.getBirthCalendar());
        data.put("deathCalendar", person.getDeathCalendar());
        data.put("deceased", person.getDeceased());
        data.put("age", person.getAge());
        data.put("titleName", person.getTitleName());
        data.put("clan", person.getClan());
        data.put("note", person.getNote());
        data.put("highlightRole", person.getHighlightRole());
        data.put("primaryParentFamilyId", person.getPrimaryParentFamilyId());
        data.put("isMountPoint", person.getIsMountPoint());
        if (person.getIsMountPoint() != null && person.getIsMountPoint()
                && person.getTargetPublicationId() != null && person.getTargetRootPersonId() != null) {
            Map<String, Object> target = new LinkedHashMap<>();
            target.put("publicationId", person.getTargetPublicationId());
            target.put("rootPersonId", person.getTargetRootPersonId());
            data.put("mountPointTarget", target);
        }
        if (person.getPhotoId() != null) {
            data.put("avatarUrl", "/api/photos/" + person.getPhotoId());
        }
        return data;
    }

    static Map<String, Object> toDocumentFamily(Family family, List<FamilyMember> members,
                                                Map<Long, String> dbIdToPersonId) {
        List<String> adults = new ArrayList<>();
        List<String> children = new ArrayList<>();
        Map<String, Object> adultRelations = new LinkedHashMap<>();
        Map<String, Object> childRelations = new LinkedHashMap<>();
        for (FamilyMember member : members) {
            String personId = member.getPersonDbId() == null ? null : dbIdToPersonId.get(member.getPersonDbId());
            if (personId == null) {
                continue;
            }
            if ("adult".equals(member.getRole())) {
                adults.add(personId);
                if (member.getRelationType() != null && !member.getRelationType().isBlank()) {
                    adultRelations.put(personId, member.getRelationType());
                }
            } else if ("child".equals(member.getRole())) {
                children.add(personId);
                if (member.getRelationType() != null && !member.getRelationType().isBlank()) {
                    childRelations.put(personId, member.getRelationType());
                }
            }
        }

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", family.getFamilyId());
        data.put("branchMode", family.getBranchMode());
        data.put("adults", adults);
        data.put("children", children);
        if (!adultRelations.isEmpty()) {
            data.put("adultRelations", adultRelations);
        }
        if (!childRelations.isEmpty()) {
            data.put("childRelations", childRelations);
        }
        return data;
    }

    private static boolean isFederated(String id) {
        return id != null && id.startsWith(PublicationService.FEDERATED_ID_PREFIX);
    }
}
