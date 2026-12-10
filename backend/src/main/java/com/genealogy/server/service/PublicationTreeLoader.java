package com.genealogy.server.service;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.AccessSubject;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Service
public class PublicationTreeLoader {

    private final PersonRepository personRepository;
    private final FamilyRepository familyRepository;
    private final FamilyMemberRepository familyMemberRepository;
    private final com.genealogy.server.repository.PublicationRepository publicationRepository;
    private final BranchMergeService branchMergeService;
    private final PublicationAuthorizationService authorizationService;
    private final PublicationViewProjector viewProjector;

    private record LoadKey(Long publicationId, Long rootPersonDbId, String idPrefix) {}

    public PublicationTreeLoader(PersonRepository personRepository,
                                 FamilyRepository familyRepository,
                                 FamilyMemberRepository familyMemberRepository,
                                 com.genealogy.server.repository.PublicationRepository publicationRepository,
                                 BranchMergeService branchMergeService) {
        this(personRepository, familyRepository, familyMemberRepository, publicationRepository, branchMergeService, null, null);
    }

    @Autowired
    public PublicationTreeLoader(PersonRepository personRepository,
                                 FamilyRepository familyRepository,
                                 FamilyMemberRepository familyMemberRepository,
                                 com.genealogy.server.repository.PublicationRepository publicationRepository,
                                 BranchMergeService branchMergeService,
                                 PublicationAuthorizationService authorizationService,
                                 PublicationViewProjector viewProjector) {
        this.personRepository = personRepository;
        this.familyRepository = familyRepository;
        this.familyMemberRepository = familyMemberRepository;
        this.publicationRepository = publicationRepository;
        this.branchMergeService = branchMergeService;
        this.authorizationService = authorizationService;
        this.viewProjector = viewProjector;
    }

    public void loadFederatedData(Long publicationId,
                                  int maxDepth,
                                  String idPrefix,
                                  Map<String, Map<String, Object>> allPeople,
                                  Map<String, Map<String, Object>> allFamilies) {
        loadFederatedData(publicationId, maxDepth, idPrefix, allPeople, allFamilies, null);
    }

    public void loadFederatedData(Long publicationId,
                                  int maxDepth,
                                  String idPrefix,
                                  Map<String, Map<String, Object>> allPeople,
                                  Map<String, Map<String, Object>> allFamilies,
                                  AccessSubject subject) {
        loadFederatedData(publicationId, maxDepth, idPrefix, allPeople, allFamilies, subject, true);
    }

    public void loadFederatedData(Long publicationId,
                                  int maxDepth,
                                  String idPrefix,
                                  Map<String, Map<String, Object>> allPeople,
                                  Map<String, Map<String, Object>> allFamilies,
                                  AccessSubject subject,
                                  boolean expandMounts) {
        loadRecursive(
                publicationId,
                null,
                0,
                maxDepth,
                idPrefix,
                allPeople,
                allFamilies,
                new HashSet<>(),
                new HashMap<>(),
                subject,
                expandMounts
        );
    }

    public void loadMountSubtree(Long targetPublicationId,
                                 Long targetRootPersonDbId,
                                 String idPrefix,
                                 Map<String, Map<String, Object>> allPeople,
                                 Map<String, Map<String, Object>> allFamilies,
                                 AccessSubject subject) {
        loadRecursive(
                targetPublicationId,
                targetRootPersonDbId,
                1,
                3,
                idPrefix,
                allPeople,
                allFamilies,
                new HashSet<>(),
                new HashMap<>(),
                subject,
                true
        );
    }

    private void loadRecursive(Long publicationId,
                               Long rootPersonDbId,
                               int currentDepth,
                               int maxDepth,
                               String idPrefix,
                               Map<String, Map<String, Object>> allPeople,
                               Map<String, Map<String, Object>> allFamilies,
                               Set<LoadKey> loaded,
                               Map<Long, Optional<Publication>> publicationCache,
                               AccessSubject subject,
                               boolean expandMounts) {
        if (currentDepth > maxDepth || !loaded.add(new LoadKey(publicationId, rootPersonDbId, idPrefix))) {
            return;
        }

        List<Person> personEntities;
        List<Family> familyEntities;
        
        if (rootPersonDbId != null) {
            BranchMergeService.SubtreeResult subtree = branchMergeService.collectSubtreeIds(publicationId, rootPersonDbId);
            personEntities = personRepository.findAllById(subtree.personDbIds());
            familyEntities = familyRepository.findAllById(subtree.familyDbIds());
        } else {
            personEntities = personRepository.findByPublicationId(publicationId);
            familyEntities = familyRepository.findByPublicationId(publicationId);
        }

        Map<Long, List<FamilyMember>> membersByFamilyId = new HashMap<>();
        if (!familyEntities.isEmpty()) {
            List<Long> familyIds = familyEntities.stream().map(Family::getId).toList();
            for (FamilyMember member : familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(familyIds)) {
                membersByFamilyId.computeIfAbsent(member.getFamilyDbId(), ignored -> new ArrayList<>()).add(member);
            }
        }
        
        Map<Long, String> dbIdToFederatedId = new HashMap<>();
        String redactionProfile = null;
        boolean redact = false;
        if (subject instanceof UserSubject user && authorizationService != null) {
            var access = authorizationService.getAccess(user.getUserId(), publicationId);
            if (access.isPresent() && "VIEWER".equals(access.get().getRole())) {
                redact = true;
                redactionProfile = access.get().getRedactionProfile();
            }
        }

        for (Person person : personEntities) {
            String federatedId = idPrefix + person.getPersonId();
            dbIdToFederatedId.put(person.getId(), federatedId);

            Map<String, Object> personJson = new LinkedHashMap<>();
            personJson.put("id", federatedId);
            personJson.put("dbId", person.getId());
            personJson.put("name", person.getName());
            personJson.put("gender", person.getGender());
            if (person.getBirth() != null) personJson.put("birth", person.getBirth());
            if (person.getDeath() != null) personJson.put("death", person.getDeath());
            if (person.getBirthYear() != null) personJson.put("birthYear", person.getBirthYear());
            if (person.getDeathYear() != null) personJson.put("deathYear", person.getDeathYear());
            if (person.getBirthCalendar() != null) personJson.put("birthCalendar", person.getBirthCalendar());
            if (person.getDeathCalendar() != null) personJson.put("deathCalendar", person.getDeathCalendar());
            if (Boolean.TRUE.equals(person.getDeceased())) personJson.put("deceased", true);
            if (person.getAge() != null) personJson.put("age", person.getAge());
            if (person.getTitleName() != null) personJson.put("titleName", person.getTitleName());
            if (person.getClan() != null) personJson.put("clan", person.getClan());
            if (person.getNote() != null) personJson.put("note", person.getNote());
            if (person.getHighlightRole() != null) personJson.put("highlightRole", person.getHighlightRole());
            if (person.getPhotoId() != null) personJson.put("avatarUrl", "/api/photos/" + person.getPhotoId());
            if (person.getPrimaryParentFamilyId() != null && !person.getPrimaryParentFamilyId().isBlank()) {
                personJson.put("primaryParentFamilyId", idPrefix + person.getPrimaryParentFamilyId());
            }
            
            if (Boolean.TRUE.equals(person.getIsMountPoint())) {
                personJson.put("isMountPoint", true);
                if (person.getTargetPublicationId() != null) {
                    Map<String, Object> target = new LinkedHashMap<>();
                    target.put("publicationId", person.getTargetPublicationId());
                    Optional<Publication> targetPub = publicationCache
                            .computeIfAbsent(person.getTargetPublicationId(), publicationRepository::findById);
                    targetPub.ifPresent(pub -> target.put("publicationTitle", pub.getTitle()));
                    if (person.getTargetRootPersonId() != null) {
                        target.put("rootPersonId", person.getTargetRootPersonId());
                    }
                    boolean canReadTarget = subject == null || authorizationService == null
                            || authorizationService.can(subject, person.getTargetPublicationId(), AccessPermission.READ_FULL)
                            || authorizationService.can(subject, person.getTargetPublicationId(), AccessPermission.READ_REDACTED);
                    if (canReadTarget) {
                        if (!expandMounts) {
                            Map<String, Object> summary = new LinkedHashMap<>();
                            summary.put("publicationId", person.getTargetPublicationId());
                            targetPub.ifPresent(pub -> {
                                summary.put("publicationTitle", pub.getTitle());
                                summary.put("latestRevision", pub.getRevision());
                            });
                            summary.put("personCount", personRepository.countByPublicationId(person.getTargetPublicationId()));
                            target.put("mountSummary", summary);
                        }
                        personJson.put("mountPointTarget", target);

                        if (expandMounts) {
                            // Recursive load only after checking the caller's access to the target publication.
                            String nextPrefix = idPrefix + "branch_" + person.getTargetPublicationId() + "_";
                            loadRecursive(person.getTargetPublicationId(), person.getTargetRootPersonId(), currentDepth + 1, maxDepth, nextPrefix, allPeople, allFamilies, loaded, publicationCache, subject, true);
                        }
                    }
                }
            }
            allPeople.put(federatedId, redact ? viewProjector.projectPerson(personJson, redactionProfile) : personJson);
        }

        for (Family family : familyEntities) {
            String federatedFamilyId = idPrefix + family.getFamilyId();
            
            List<FamilyMember> members = membersByFamilyId.getOrDefault(family.getId(), List.of());
            List<String> adults = new ArrayList<>();
            List<String> children = new ArrayList<>();
            Map<String, String> adultRelations = new LinkedHashMap<>();
            Map<String, String> childRelations = new LinkedHashMap<>();

            for (FamilyMember member : members) {
                String federatedPersonId = dbIdToFederatedId.get(member.getPersonDbId());
                if (federatedPersonId != null) {
                    if ("adult".equals(member.getRole())) {
                        adults.add(federatedPersonId);
                        if (member.getRelationType() != null && !member.getRelationType().isBlank()) {
                            adultRelations.put(federatedPersonId, member.getRelationType());
                        }
                    } else {
                        children.add(federatedPersonId);
                        if (member.getRelationType() != null && !member.getRelationType().isBlank()) {
                            childRelations.put(federatedPersonId, member.getRelationType());
                        }
                    }
                }
            }

            Map<String, Object> familyJson = new LinkedHashMap<>();
            familyJson.put("id", federatedFamilyId);
            familyJson.put("adults", adults);
            familyJson.put("children", children);
            if (family.getBranchMode() != null) familyJson.put("branchMode", family.getBranchMode());
            if (!childRelations.isEmpty()) familyJson.put("childRelations", childRelations);
            if (!adultRelations.isEmpty()) familyJson.put("adultRelations", adultRelations);
            
            allFamilies.put(federatedFamilyId, familyJson);
        }
    }

    private Optional<String> loadPublicationTitle(Long publicationId) {
        return publicationRepository.findById(publicationId).map(Publication::getTitle);
    }
}
