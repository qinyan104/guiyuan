package com.genealogy.server.service;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Photo;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.HashSet;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class BranchMergeService {

    private static final Logger log = LoggerFactory.getLogger(BranchMergeService.class);

    private final PersonRepository personRepository;
    private final FamilyRepository familyRepository;
    private final FamilyMemberRepository familyMemberRepository;
    private final PhotoService photoService;
    private final PublicationAuthorizationService authorizationService;

    public BranchMergeService(PersonRepository personRepository,
                              FamilyRepository familyRepository,
                              FamilyMemberRepository familyMemberRepository,
                              PhotoService photoService,
                              PublicationAuthorizationService authorizationService) {
        this.personRepository = personRepository;
        this.familyRepository = familyRepository;
        this.familyMemberRepository = familyMemberRepository;
        this.photoService = photoService;
        this.authorizationService = authorizationService;
    }

    public record SubtreeResult(Set<Long> personDbIds, Set<Long> familyDbIds) {}

    @Transactional
    public void mergeBranch(Long masterPubId, String mountPointPersonId, UserSubject subject) {
        Person mountPoint = personRepository.findByPublicationIdAndPersonId(masterPubId, mountPointPersonId)
                .orElseThrow(() -> new NotFoundException("Person not found"));

        if (!Boolean.TRUE.equals(mountPoint.getIsMountPoint()) || mountPoint.getTargetPublicationId() == null) {
            throw new BadRequestException("Invalid branch mount point");
        }

        Long targetPubId = mountPoint.getTargetPublicationId();
        authorizationService.require(subject, targetPubId, AccessPermission.READ_FULL);

        String idPrefix = resolveMergePrefix(masterPubId, targetPubId, mountPoint.getId());

        if (mountPoint.getTargetRootPersonId() == null) {
            throw new BadRequestException("请先选择目标族谱中的合并人物");
        }
        Person rootPerson = personRepository.findById(mountPoint.getTargetRootPersonId())
                .filter(person -> targetPubId.equals(person.getPublicationId()))
                .orElseThrow(() -> new BadRequestException("目标合并人物不存在"));
        if (!sameName(mountPoint, rootPerson)) {
            throw new BadRequestException("两位合并人物的姓名必须一致");
        }
        if (Boolean.TRUE.equals(rootPerson.getIsMountPoint())) {
            throw new BadRequestException("目标合并人物本身仍是挂载点，请先处理其挂载关系");
        }
        SubtreeResult result = collectSubtreeIds(targetPubId, rootPerson.getId());
        List<Person> targetPeople = personRepository.findAllById(result.personDbIds());
        if (targetPeople.stream().anyMatch(person -> Boolean.TRUE.equals(person.getIsMountPoint()))) {
            throw new BadRequestException("合并范围内包含嵌套挂载点，请先处理其挂载关系");
        }
        List<Family> targetFamilies = familyRepository.findAllById(result.familyDbIds());
        Map<Long, Person> sourcePeopleByDbId = targetPeople.stream()
                .collect(java.util.stream.Collectors.toMap(Person::getId, person -> person));
        if (targetPeople.stream().anyMatch(person -> !targetPubId.equals(person.getPublicationId()))) {
            throw new BadRequestException("家庭成员不属于该支谱，无法合并");
        }
        // 家庭成员必须全部可解析且属于该支谱；任何缺失都在写入前整体拒绝。
        Map<Long, Person> referencedPeople = new LinkedHashMap<>();
        referencedPeople.put(rootPerson.getId(), rootPerson);
        Map<Long, List<FamilyMember>> sourceMembers = new HashMap<>();
        if (!targetFamilies.isEmpty()) {
            List<Long> targetFamilyIds = targetFamilies.stream().map(Family::getId).toList();
            for (FamilyMember member : familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(targetFamilyIds)) {
                sourceMembers.computeIfAbsent(member.getFamilyDbId(), ignored -> new ArrayList<>()).add(member);
            }
        }
        for (Family targetFamily : targetFamilies) {
            List<FamilyMember> members = sourceMembers.getOrDefault(targetFamily.getId(), List.of());
            for (FamilyMember member : members) {
                Person memberPerson = sourcePeopleByDbId.get(member.getPersonDbId());
                if (memberPerson == null) {
                    memberPerson = personRepository.findById(member.getPersonDbId()).orElse(null);
                }
                if (memberPerson == null) {
                    throw new BadRequestException("家庭成员映射不完整，无法合并支系");
                }
                if (!targetPubId.equals(memberPerson.getPublicationId())) {
                    throw new BadRequestException("家庭成员不属于该支谱，无法合并");
                }
                referencedPeople.put(memberPerson.getId(), memberPerson);
            }
        }
        Map<String, Long> mergedPersonDbIds = new HashMap<>();
        mergedPersonDbIds.put(rootPerson.getPersonId(), mountPoint.getId());

        Set<String> mergedFamilyIds = targetFamilies.stream()
                .map(Family::getFamilyId)
                .collect(java.util.stream.Collectors.toSet());

        Long previousPhotoId = mountPoint.getPhotoId();
        copyProfile(rootPerson, mountPoint);
        // mountPoint 保留总谱中原有的 primaryParentFamilyId，不被支系外部家庭覆盖
        if (rootPerson.getPhotoId() != null) {
            Photo clonedPhoto = photoService.clonePhotoForPerson(rootPerson.getPhotoId(), mountPoint.getId());
            if (clonedPhoto == null) {
                throw new BadRequestException("根人物照片不存在，无法合并支系");
            }
            mountPoint.setPhotoId(clonedPhoto.getId());
        } else {
            mountPoint.setPhotoId(null);
        }
        personRepository.save(mountPoint);
        if (previousPhotoId != null && !previousPhotoId.equals(mountPoint.getPhotoId())) {
            photoService.deletePhotoForPerson(previousPhotoId, mountPoint.getId());
        }

        for (Person sourcePerson : referencedPeople.values()) {
            if (sourcePerson.getId().equals(rootPerson.getId())) {
                continue;
            }
            Person mergedPerson = new Person();
            mergedPerson.setPublicationId(masterPubId);
            mergedPerson.setPersonId(idPrefix + sourcePerson.getPersonId());
            mergedPerson.setName(sourcePerson.getName());
            mergedPerson.setGender(sourcePerson.getGender());
            mergedPerson.setBirth(sourcePerson.getBirth());
            mergedPerson.setDeath(sourcePerson.getDeath());
            mergedPerson.setBirthYear(sourcePerson.getBirthYear());
            mergedPerson.setDeathYear(sourcePerson.getDeathYear());
            mergedPerson.setBirthCalendar(sourcePerson.getBirthCalendar());
            mergedPerson.setDeathCalendar(sourcePerson.getDeathCalendar());
            mergedPerson.setDeceased(sourcePerson.getDeceased());
            mergedPerson.setAge(sourcePerson.getAge());
            mergedPerson.setTitleName(sourcePerson.getTitleName());
            mergedPerson.setClan(sourcePerson.getClan());
            mergedPerson.setNote(sourcePerson.getNote());
            mergedPerson.setHighlightRole(sourcePerson.getHighlightRole());
            String sourcePrimaryFamilyId = sourcePerson.getPrimaryParentFamilyId();
            mergedPerson.setPrimaryParentFamilyId(
                    sourcePrimaryFamilyId != null && mergedFamilyIds.contains(sourcePrimaryFamilyId)
                            ? idPrefix + sourcePrimaryFamilyId
                            : null);
            mergedPerson.setIsMountPoint(Boolean.TRUE.equals(sourcePerson.getIsMountPoint()));
            mergedPerson.setTargetPublicationId(sourcePerson.getTargetPublicationId());
            mergedPerson.setTargetRootPersonId(sourcePerson.getTargetRootPersonId());

            mergedPerson = personRepository.save(mergedPerson);

            if (sourcePerson.getPhotoId() != null) {
                Photo clonedPhoto = photoService.clonePhotoForPerson(sourcePerson.getPhotoId(), mergedPerson.getId());
                if (clonedPhoto == null) {
                    throw new BadRequestException("人物照片不存在，无法合并支系");
                }
                mergedPerson.setPhotoId(clonedPhoto.getId());
                mergedPerson = personRepository.save(mergedPerson);
            }

            mergedPersonDbIds.put(sourcePerson.getPersonId(), mergedPerson.getId());
        }

        // Clone collected families
        List<FamilyMember> allMergedMembers = new ArrayList<>();
        for (Family sourceFamily : targetFamilies) {
            Family mergedFamily = new Family();
            mergedFamily.setPublicationId(masterPubId);
            mergedFamily.setFamilyId(idPrefix + sourceFamily.getFamilyId());
            mergedFamily.setBranchMode(sourceFamily.getBranchMode());
            mergedFamily = familyRepository.save(mergedFamily);

            List<FamilyMember> members = sourceMembers.getOrDefault(sourceFamily.getId(), List.of());
            for (FamilyMember sourceMember : members) {
                Person sourceMemberPerson = referencedPeople.get(sourceMember.getPersonDbId());
                Long mergedPersonDbId = mergedPersonDbIds.get(sourceMemberPerson.getPersonId());
                if (mergedPersonDbId == null) {
                    throw new BadRequestException("家庭成员映射失败，无法合并支系");
                }

                FamilyMember mergedMember = new FamilyMember();
                mergedMember.setFamilyDbId(mergedFamily.getId());
                mergedMember.setPersonDbId(mergedPersonDbId);
                mergedMember.setRole(sourceMember.getRole());
                mergedMember.setRelationType(sourceMember.getRelationType());
                mergedMember.setSortOrder(sourceMember.getSortOrder());
                allMergedMembers.add(mergedMember);
            }
        }
        if (!allMergedMembers.isEmpty()) {
            familyMemberRepository.saveAll(allMergedMembers);
        }

        mountPoint.setIsMountPoint(false);
        mountPoint.setTargetPublicationId(null);
        mountPoint.setTargetRootPersonId(null);
        personRepository.save(mountPoint);
    }

    private String resolveMergePrefix(Long masterPubId, Long targetPubId, Long mountPointDbId) {
        String basePrefix = "merged_" + targetPubId + "_";
        List<Person> existingPeople = personRepository.findByPublicationId(masterPubId);
        List<Family> existingFamilies = familyRepository.findByPublicationId(masterPubId);
        if (!hasPrefix(existingPeople, existingFamilies, basePrefix)) {
            return basePrefix;
        }
        String candidate = "merged_" + targetPubId + "_" + mountPointDbId + "_";
        int suffix = 2;
        while (hasPrefix(existingPeople, existingFamilies, candidate)) {
            candidate = "merged_" + targetPubId + "_" + mountPointDbId + "_" + suffix++ + "_";
        }
        return candidate;
    }

    private boolean hasPrefix(List<Person> people, List<Family> families, String prefix) {
        for (Person p : people) {
            if (p.getPersonId() != null && p.getPersonId().startsWith(prefix)) {
                return true;
            }
        }
        for (Family f : families) {
            if (f.getFamilyId() != null && f.getFamilyId().startsWith(prefix)) {
                return true;
            }
        }
        return false;
    }

    private void copyProfile(Person source, Person target) {
        target.setName(source.getName());
        target.setGender(source.getGender());
        target.setBirth(source.getBirth());
        target.setDeath(source.getDeath());
        target.setBirthYear(source.getBirthYear());
        target.setDeathYear(source.getDeathYear());
        target.setBirthCalendar(source.getBirthCalendar());
        target.setDeathCalendar(source.getDeathCalendar());
        target.setDeceased(source.getDeceased());
        target.setAge(source.getAge());
        target.setTitleName(source.getTitleName());
        target.setClan(source.getClan());
        target.setNote(source.getNote());
        target.setHighlightRole(source.getHighlightRole());
    }

    private boolean sameName(Person left, Person right) {
        return left.getName() != null && right.getName() != null
                && left.getName().trim().equals(right.getName().trim());
    }

    public SubtreeResult collectSubtreeIds(Long rootPersonDbId) {
        Long publicationId = personRepository.findById(rootPersonDbId)
                .map(Person::getPublicationId)
                .orElseThrow(() -> new NotFoundException("Person not found"));
        return collectSubtreeIds(publicationId, rootPersonDbId);
    }

    public SubtreeResult collectSubtreeIds(Long publicationId, Long rootPersonDbId) {
        Set<Long> collectedPersonDbIds = new HashSet<>();
        Set<Long> collectedFamilyDbIds = new HashSet<>();
        Map<Long, List<FamilyMember>> membershipsByPersonId = new HashMap<>();
        Map<Long, List<FamilyMember>> membershipsByFamilyId = new HashMap<>();

        for (FamilyMember membership : familyMemberRepository
                .findByPublicationIdOrderByFamilyDbIdAscSortOrderAsc(publicationId)) {
            membershipsByPersonId.computeIfAbsent(membership.getPersonDbId(), ignored -> new ArrayList<>())
                    .add(membership);
            membershipsByFamilyId.computeIfAbsent(membership.getFamilyDbId(), ignored -> new ArrayList<>())
                    .add(membership);
        }

        Set<Long> frontier = new HashSet<>();

        frontier.add(rootPersonDbId);
        collectedPersonDbIds.add(rootPersonDbId);

        while (!frontier.isEmpty()) {
            Set<Long> familyDbIds = new HashSet<>();

            for (Long personDbId : frontier) {
                for (FamilyMember membership : membershipsByPersonId.getOrDefault(personDbId, List.of())) {
                    if ("adult".equals(membership.getRole()) && collectedFamilyDbIds.add(membership.getFamilyDbId())) {
                        familyDbIds.add(membership.getFamilyDbId());
                    }
                }
            }

            if (familyDbIds.isEmpty()) {
                break;
            }

            Set<Long> nextFrontier = new HashSet<>();
            for (Long familyDbId : familyDbIds) {
                for (FamilyMember fm : membershipsByFamilyId.getOrDefault(familyDbId, List.of())) {
                    boolean added = collectedPersonDbIds.add(fm.getPersonDbId());
                    if (added && "child".equals(fm.getRole())) {
                        nextFrontier.add(fm.getPersonDbId());
                    }
                }
            }
            frontier = nextFrontier;
        }
        return new SubtreeResult(collectedPersonDbIds, collectedFamilyDbIds);
    }
}
