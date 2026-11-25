package com.genealogy.server.service;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.BranchSyncRequest;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.repository.BranchSyncRequestRepository;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class BranchStewardshipService {

    private final PublicationRepository publicationRepository;
    private final PersonRepository personRepository;
    private final FamilyRepository familyRepository;
    private final FamilyMemberRepository familyMemberRepository;
    private final PublicationAccessRepository accessRepository;
    private final BranchSyncRequestRepository syncRequestRepository;
    private final BranchMergeService branchMergeService;
    private final PublicationTreeLoader treeLoader;
    private final PublicationAuthorizationService authorizationService;
    private final UserRepository userRepository;

    public BranchStewardshipService(PublicationRepository publicationRepository,
                                    PersonRepository personRepository,
                                    FamilyRepository familyRepository,
                                    FamilyMemberRepository familyMemberRepository,
                                    PublicationAccessRepository accessRepository,
                                    BranchSyncRequestRepository syncRequestRepository,
                                    BranchMergeService branchMergeService,
                                    PublicationTreeLoader treeLoader,
                                    PublicationAuthorizationService authorizationService,
                                    UserRepository userRepository) {
        this.publicationRepository = publicationRepository;
        this.personRepository = personRepository;
        this.familyRepository = familyRepository;
        this.familyMemberRepository = familyMemberRepository;
        this.accessRepository = accessRepository;
        this.syncRequestRepository = syncRequestRepository;
        this.branchMergeService = branchMergeService;
        this.treeLoader = treeLoader;
        this.authorizationService = authorizationService;
        this.userRepository = userRepository;
    }

    /**
     * 一键裂变分房：从总谱提取指定节点及其后代创建独立子谱，并将原节点设为挂载点。
     */
    @Transactional
    public Map<String, Object> splitBranch(Long masterPubId, String rootPersonId, String branchTitle,
                                           Long stewardUserId, UserSubject operator) {
        Publication master = publicationRepository.findById(masterPubId)
                .orElseThrow(() -> new NotFoundException("总谱不存在"));
        Person rootPerson = personRepository.findByPublicationIdAndPersonId(masterPubId, rootPersonId)
                .orElseThrow(() -> new NotFoundException("起始人物不存在"));
        if (Boolean.TRUE.equals(rootPerson.getIsMountPoint())) {
            throw new ConflictException("该人物已是分支挂载点");
        }

        BranchMergeService.SubtreeResult subtree = branchMergeService.collectSubtreeIds(masterPubId, rootPerson.getId());
        List<Person> sourcePersons = personRepository.findByPublicationId(masterPubId).stream()
                .filter(p -> subtree.personDbIds().contains(p.getId()))
                .toList();
        List<Family> sourceFamilies = familyRepository.findByPublicationId(masterPubId).stream()
                .filter(f -> subtree.familyDbIds().contains(f.getId()))
                .toList();

        Publication branch = new Publication();
        branch.setTitle(branchTitle != null && !branchTitle.isBlank() ? branchTitle.trim() : rootPerson.getName() + "支谱");
        branch.setSubtitle("由「" + master.getTitle() + "」分房裂变");
        branch.setRevision(1L);
        branch = publicationRepository.save(branch);

        grantAccess(branch.getId(), operator.getUserId(), "OWNER", operator.getUserId());
        if (stewardUserId != null && !stewardUserId.equals(operator.getUserId())) {
            userRepository.findById(stewardUserId)
                    .orElseThrow(() -> new NotFoundException("指定的房头负责人用户不存在"));
            grantAccess(branch.getId(), stewardUserId, "EDITOR", operator.getUserId());
        }

        Map<Long, Long> personDbIdMap = new HashMap<>();
        Long newRootPersonDbId = null;
        for (Person src : sourcePersons) {
            Person copy = copyPerson(src, branch.getId());
            copy = personRepository.save(copy);
            personDbIdMap.put(src.getId(), copy.getId());
            if (src.getId().equals(rootPerson.getId())) {
                newRootPersonDbId = copy.getId();
            }
        }

        String focusFamilyId = null;
        for (Family srcFam : sourceFamilies) {
            Family copyFam = new Family();
            copyFam.setPublicationId(branch.getId());
            copyFam.setFamilyId(srcFam.getFamilyId());
            copyFam.setBranchMode(srcFam.getBranchMode());
            copyFam = familyRepository.save(copyFam);

            List<FamilyMember> members = familyMemberRepository.findByFamilyDbIdOrderBySortOrder(srcFam.getId());
            for (FamilyMember m : members) {
                Long mappedPersonDbId = personDbIdMap.get(m.getPersonDbId());
                if (mappedPersonDbId == null) continue;
                FamilyMember copyMember = new FamilyMember();
                copyMember.setFamilyDbId(copyFam.getId());
                copyMember.setPersonDbId(mappedPersonDbId);
                copyMember.setRole(m.getRole());
                copyMember.setRelationType(m.getRelationType());
                copyMember.setSortOrder(m.getSortOrder());
                familyMemberRepository.save(copyMember);
                if (focusFamilyId == null && "adult".equals(m.getRole()) && mappedPersonDbId.equals(newRootPersonDbId)) {
                    focusFamilyId = copyFam.getFamilyId();
                }
            }
            if (focusFamilyId == null) {
                focusFamilyId = copyFam.getFamilyId();
            }
        }
        if (focusFamilyId != null) {
            branch.setFocusFamilyId(focusFamilyId);
            publicationRepository.save(branch);
        }

        rootPerson.setIsMountPoint(true);
        rootPerson.setTargetPublicationId(branch.getId());
        rootPerson.setTargetRootPersonId(newRootPersonDbId);
        personRepository.save(rootPerson);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("branchPublicationId", branch.getId());
        result.put("branchTitle", branch.getTitle());
        result.put("mountPersonId", rootPerson.getPersonId());
        result.put("targetRootPersonId", newRootPersonDbId);
        result.put("copiedPersonCount", personDbIdMap.size());
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> loadSingleMount(Long masterPubId, String mountPersonId, UserSubject subject) {
        Person mountPerson = personRepository.findByPublicationIdAndPersonId(masterPubId, mountPersonId)
                .orElseThrow(() -> new NotFoundException("人物不存在"));
        if (!Boolean.TRUE.equals(mountPerson.getIsMountPoint()) || mountPerson.getTargetPublicationId() == null) {
            throw new BadRequestException("该人物不是有效挂载点");
        }
        Long targetPubId = mountPerson.getTargetPublicationId();
        boolean canRead = authorizationService.can(subject, targetPubId, AccessPermission.READ_FULL)
                || authorizationService.can(subject, targetPubId, AccessPermission.READ_REDACTED);
        if (!canRead) {
            throw new com.genealogy.server.exception.ForbiddenException("无权访问挂载支谱");
        }

        Map<String, Map<String, Object>> people = new LinkedHashMap<>();
        Map<String, Map<String, Object>> families = new LinkedHashMap<>();
        String prefix = "branch_" + targetPubId + "_";
        treeLoader.loadMountSubtree(targetPubId, mountPerson.getTargetRootPersonId(), prefix, people, families, subject);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("publicationId", targetPubId);
        result.put("prefix", prefix);
        result.put("people", people);
        result.put("families", families);
        return result;
    }

    @Transactional
    public Map<String, Object> submitSyncRequest(Long branchPubId, Long masterPubId, String mountPersonId,
                                                 String summary, UserSubject submitter) {
        Publication branch = publicationRepository.findById(branchPubId)
                .orElseThrow(() -> new NotFoundException("支谱不存在"));
        Person mountPerson = personRepository.findByPublicationIdAndPersonId(masterPubId, mountPersonId)
                .orElseThrow(() -> new NotFoundException("总谱挂载节点不存在"));
        if (!Boolean.TRUE.equals(mountPerson.getIsMountPoint())
                || !branchPubId.equals(mountPerson.getTargetPublicationId())) {
            throw new BadRequestException("总谱节点未挂载当前支谱");
        }

        BranchSyncRequest req = new BranchSyncRequest();
        req.setMasterPublicationId(masterPubId);
        req.setMountPersonId(mountPersonId);
        req.setBranchPublicationId(branchPubId);
        req.setSubmittedByUserId(submitter.getUserId());
        req.setTargetRevision(branch.getRevision() != null ? branch.getRevision() : 1L);
        req.setSummary(summary != null ? summary.trim() : null);
        req.setStatus("PENDING");
        req = syncRequestRepository.save(req);
        return toSyncMap(req);
    }

    public List<Map<String, Object>> listSyncRequests(Long masterPubId) {
        return syncRequestRepository.findByMasterPublicationIdOrderByCreatedAtDesc(masterPubId).stream()
                .map(this::toSyncMap)
                .toList();
    }

    @Transactional
    public Map<String, Object> acceptSyncRequest(Long masterPubId, Long reqId, UserSubject reviewer) {
        BranchSyncRequest req = syncRequestRepository.findById(reqId)
                .filter(item -> masterPubId.equals(item.getMasterPublicationId()))
                .orElseThrow(() -> new NotFoundException("同步申请不存在"));
        req.setStatus("ACCEPTED");
        req.setAcceptedRevision(req.getTargetRevision());
        req.setReviewedByUserId(reviewer.getUserId());
        req = syncRequestRepository.save(req);
        return toSyncMap(req);
    }

    @Transactional
    public Map<String, Object> rejectSyncRequest(Long masterPubId, Long reqId, UserSubject reviewer) {
        BranchSyncRequest req = syncRequestRepository.findById(reqId)
                .filter(item -> masterPubId.equals(item.getMasterPublicationId()))
                .orElseThrow(() -> new NotFoundException("同步申请不存在"));
        req.setStatus("REJECTED");
        req.setReviewedByUserId(reviewer.getUserId());
        req = syncRequestRepository.save(req);
        return toSyncMap(req);
    }

    private void grantAccess(Long publicationId, Long userId, String role, Long createdBy) {
        if (accessRepository.findByPublicationIdAndUserId(publicationId, userId).isEmpty()) {
            PublicationAccess access = new PublicationAccess();
            access.setPublicationId(publicationId);
            access.setUserId(userId);
            access.setRole(role);
            access.setCreatedBy(createdBy);
            accessRepository.save(access);
        }
    }

    private Person copyPerson(Person src, Long targetPublicationId) {
        Person p = new Person();
        p.setPublicationId(targetPublicationId);
        p.setPersonId(src.getPersonId());
        p.setName(src.getName());
        p.setGender(src.getGender());
        p.setBirth(src.getBirth());
        p.setDeath(src.getDeath());
        p.setBirthYear(src.getBirthYear());
        p.setDeathYear(src.getDeathYear());
        p.setBirthCalendar(src.getBirthCalendar());
        p.setDeathCalendar(src.getDeathCalendar());
        p.setDeceased(src.getDeceased());
        p.setAge(src.getAge());
        p.setTitleName(src.getTitleName());
        p.setClan(src.getClan());
        p.setNote(src.getNote());
        p.setHighlightRole(src.getHighlightRole());
        p.setPrimaryParentFamilyId(src.getPrimaryParentFamilyId());
        return p;
    }

    private Map<String, Object> toSyncMap(BranchSyncRequest req) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", req.getId());
        map.put("masterPublicationId", req.getMasterPublicationId());
        map.put("mountPersonId", req.getMountPersonId());
        map.put("branchPublicationId", req.getBranchPublicationId());
        map.put("submittedByUserId", req.getSubmittedByUserId());
        map.put("targetRevision", req.getTargetRevision());
        map.put("acceptedRevision", req.getAcceptedRevision());
        map.put("summary", req.getSummary());
        map.put("status", req.getStatus());
        map.put("createdAt", req.getCreatedAt());
        map.put("updatedAt", req.getUpdatedAt());
        return map;
    }
}
