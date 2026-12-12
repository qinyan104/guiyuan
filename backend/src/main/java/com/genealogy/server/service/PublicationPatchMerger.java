package com.genealogy.server.service;

import com.genealogy.server.dto.PublicationPatchRequest;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.types.FamilyUnit;
import com.genealogy.server.types.MountPointTarget;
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

    static PublicationData merge(List<Person> existingPersons,
                                 List<Family> existingFamilies,
                                 Map<Long, List<FamilyMember>> membersByFamilyDbId,
                                 PublicationPatchRequest patch) {
        Map<String, com.genealogy.server.types.Person> people = new LinkedHashMap<>();
        for (Person person : existingPersons) people.put(person.getPersonId(), toDocumentPerson(person));
        patch.getDeletedPersonIds().forEach(people::remove);
        patch.getPeople().forEach((id, person) -> {
            if (!isFederated(id) && person != null) people.put(id, person);
        });

        Map<Long, String> dbIdToPersonId = new HashMap<>();
        existingPersons.forEach(person -> dbIdToPersonId.put(person.getId(), person.getPersonId()));
        Map<String, FamilyUnit> families = new LinkedHashMap<>();
        for (Family family : existingFamilies) {
            families.put(family.getFamilyId(), toDocumentFamily(family,
                    membersByFamilyDbId.getOrDefault(family.getId(), List.of()), dbIdToPersonId));
        }
        patch.getDeletedFamilyIds().forEach(families::remove);
        patch.getFamilies().forEach((id, family) -> {
            if (!isFederated(id) && family != null) families.put(id, family);
        });
        pruneDeletedPersons(families, patch.getDeletedPersonIds());
        return new PublicationData(null, null, null, people, families, null, null, null);
    }

    /** Delete-only patches also remove all memberships and relation entries for those people. */
    private static void pruneDeletedPersons(Map<String, FamilyUnit> families, List<String> deletedPersonIds) {
        if (deletedPersonIds.isEmpty()) return;
        Set<String> removed = new HashSet<>(deletedPersonIds);
        families.replaceAll((id, family) -> new FamilyUnit(family.id(),
                family.adults().stream().filter(personId -> personId == null || !removed.contains(personId)).toList(),
                family.children().stream().filter(personId -> personId == null || !removed.contains(personId)).toList(),
                family.branchMode(), pruneRelations(family.childRelations(), removed),
                pruneRelations(family.adultRelations(), removed)));
    }

    private static Map<String, String> pruneRelations(Map<String, String> relations, Set<String> removed) {
        Map<String, String> result = new LinkedHashMap<>(relations);
        removed.forEach(result::remove);
        return result;
    }

    static com.genealogy.server.types.Person toDocumentPerson(Person person) {
        var data = com.genealogy.server.types.Person.builder()
                .id(person.getPersonId())
                .name(person.getName())
                .gender(person.getGender())
                .birth(person.getBirth())
                .death(person.getDeath())
                .birthYear(person.getBirthYear())
                .deathYear(person.getDeathYear())
                .birthCalendar(person.getBirthCalendar())
                .deathCalendar(person.getDeathCalendar())
                .deceased(person.getDeceased())
                .age(person.getAge())
                .titleName(person.getTitleName())
                .clan(person.getClan())
                .note(person.getNote())
                .highlightRole(person.getHighlightRole())
                .primaryParentFamilyId(person.getPrimaryParentFamilyId())
                .isMountPoint(person.getIsMountPoint());
        if (Boolean.TRUE.equals(person.getIsMountPoint())
                && person.getTargetPublicationId() != null && person.getTargetRootPersonId() != null) {
            data.mountPointTarget(new MountPointTarget(person.getTargetPublicationId(), person.getTargetRootPersonId()));
        }
        if (person.getPhotoId() != null) data.avatarUrl("/api/photos/" + person.getPhotoId());
        return data.build();
    }

    static FamilyUnit toDocumentFamily(Family family, List<FamilyMember> members,
                                                Map<Long, String> dbIdToPersonId) {
        List<String> adults = new ArrayList<>();
        List<String> children = new ArrayList<>();
        Map<String, String> adultRelations = new LinkedHashMap<>();
        Map<String, String> childRelations = new LinkedHashMap<>();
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

        return new FamilyUnit(family.getFamilyId(), adults, children, family.getBranchMode(),
                childRelations, adultRelations);
    }

    private static boolean isFederated(String id) {
        return id != null && id.startsWith(PublicationService.FEDERATED_ID_PREFIX);
    }
}
