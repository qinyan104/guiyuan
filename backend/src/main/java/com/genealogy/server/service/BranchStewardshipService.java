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
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.repository.BranchSyncRequestRepository;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.orm.ObjectOptimisticLockingFailureException;

import java.util.*;

@Service
public class BranchStewardshipService {

    private static final ObjectMapper MERGE_BASE_MAPPER = new ObjectMapper();
    private static final TypeReference<Map<String, Map<String, String>>> MERGE_BASE_TYPE = new TypeReference<>() {};
    private static final String FAMILY_BASE_PREFIX = "__family__:";
    private static final String FAMILY_MEMBERS_FIELD = "members";
    private static final String FAMILY_MODE_FIELD = "branchMode";
    private static final List<String> MERGE_FIELDS = List.of(
            "name", "gender", "birth", "death", "birthYear", "deathYear",
            "birthCalendar", "deathCalendar", "deceased", "age",
            "titleName", "clan", "note", "highlightRole");

    private final PublicationRepository publicationRepository;
    private final PersonRepository personRepository;
    private final FamilyRepository familyRepository;
    private final FamilyMemberRepository familyMemberRepository;
    private final PublicationAccessRepository accessRepository;
    private final BranchSyncRequestRepository syncRequestRepository;
    private final BranchMergeService branchMergeService;
    private final PublicationTreeLoader treeLoader;
    private final PhotoService photoService;
    private final PublicationAuthorizationService authorizationService;
    private final UserRepository userRepository;
    private final TransactionTemplate insertTransaction;

    public BranchStewardshipService(PublicationRepository publicationRepository,
                                    PersonRepository personRepository,
                                    FamilyRepository familyRepository,
                                    FamilyMemberRepository familyMemberRepository,
                                    PublicationAccessRepository accessRepository,
                                    BranchSyncRequestRepository syncRequestRepository,
                                    BranchMergeService branchMergeService,
                                    PublicationTreeLoader treeLoader,
                                    PhotoService photoService,
                                    PublicationAuthorizationService authorizationService,
                                    UserRepository userRepository,
                                    PlatformTransactionManager transactionManager) {
        this.publicationRepository = publicationRepository;
        this.personRepository = personRepository;
        this.familyRepository = familyRepository;
        this.familyMemberRepository = familyMemberRepository;
        this.accessRepository = accessRepository;
        this.syncRequestRepository = syncRequestRepository;
        this.branchMergeService = branchMergeService;
        this.treeLoader = treeLoader;
        this.photoService = photoService;
        this.authorizationService = authorizationService;
        this.userRepository = userRepository;
        this.insertTransaction = new TransactionTemplate(transactionManager);
        this.insertTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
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
        List<Person> sourcePersons = subtree.personDbIds().isEmpty()
                ? List.of()
                : personRepository.findAllById(subtree.personDbIds()).stream()
                    .filter(p -> masterPubId.equals(p.getPublicationId()))
                    .toList();
        List<Family> sourceFamilies = subtree.familyDbIds().isEmpty()
                ? List.of()
                : familyRepository.findAllById(subtree.familyDbIds()).stream()
                    .filter(f -> masterPubId.equals(f.getPublicationId()))
                    .toList();

        Publication branch = new Publication();
        branch.setUserId(operator.getUserId());
        branch.setTitle(branchTitle != null && !branchTitle.isBlank() ? branchTitle.trim() : rootPerson.getName() + "支谱");
        branch.setSubtitle("由「" + master.getTitle() + "」分房裂变");
        branch = publicationRepository.save(branch);

        grantAccess(branch.getId(), operator.getUserId(), "OWNER", operator.getUserId());
        if (stewardUserId != null && !stewardUserId.equals(operator.getUserId())) {
            userRepository.findById(stewardUserId)
                    .orElseThrow(() -> new NotFoundException("指定的房头负责人用户不存在"));
            grantAccess(branch.getId(), stewardUserId, "EDITOR", operator.getUserId());
        }

        Map<Long, Long> personDbIdMap = new HashMap<>();
        Long newRootPersonDbId = null;
        List<Person> branchPersons = new ArrayList<>();
        for (Person src : sourcePersons) {
            Person copy = copyPerson(src, branch.getId());
            if (src.getId().equals(rootPerson.getId())) {
                // 根人物的原生父母家庭在分房向下子树之外，不能保留无效引用。
                copy.setPrimaryParentFamilyId(null);
            }
            copy = personRepository.save(copy);
            personDbIdMap.put(src.getId(), copy.getId());
            branchPersons.add(copy);
            if (src.getId().equals(rootPerson.getId())) {
                newRootPersonDbId = copy.getId();
            }
        }
        Map<Long, List<FamilyMember>> sourceMembersByFamily = new HashMap<>();
        if (!sourceFamilies.isEmpty()) {
            List<Long> sourceFamilyIds = sourceFamilies.stream().map(Family::getId).toList();
            for (FamilyMember m : familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(sourceFamilyIds)) {
                sourceMembersByFamily.computeIfAbsent(m.getFamilyDbId(), ignored -> new ArrayList<>()).add(m);
            }
        }

        // 分房时同时保存人物字段与家庭关系快照，作为归宗三方合并基线。
        branch.setBranchBaseJson(serializeMergeBase(branchPersons, sourceFamilies, sourceMembersByFamily, sourcePersons));
        branch = publicationRepository.save(branch);

        String focusFamilyId = null;
        List<FamilyMember> membersToSave = new ArrayList<>();
        for (Family srcFam : sourceFamilies) {
            Family copyFam = new Family();
            copyFam.setPublicationId(branch.getId());
            copyFam.setFamilyId(srcFam.getFamilyId());
            copyFam.setBranchMode(srcFam.getBranchMode());
            copyFam = familyRepository.save(copyFam);

            List<FamilyMember> members = sourceMembersByFamily.getOrDefault(srcFam.getId(), List.of());
            for (FamilyMember m : members) {
                Long mappedPersonDbId = personDbIdMap.get(m.getPersonDbId());
                if (mappedPersonDbId == null) {
                    throw new ConflictException("支系家庭成员映射不完整，无法拆分");
                }
                FamilyMember copyMember = new FamilyMember();
                copyMember.setFamilyDbId(copyFam.getId());
                copyMember.setPersonDbId(mappedPersonDbId);
                copyMember.setRole(m.getRole());
                copyMember.setRelationType(m.getRelationType());
                copyMember.setSortOrder(m.getSortOrder());
                membersToSave.add(copyMember);
                if (focusFamilyId == null && "adult".equals(m.getRole()) && mappedPersonDbId.equals(newRootPersonDbId)) {
                    focusFamilyId = copyFam.getFamilyId();
                }
            }
            if (focusFamilyId == null) {
                focusFamilyId = copyFam.getFamilyId();
            }
        }
        if (!membersToSave.isEmpty()) {
            familyMemberRepository.saveAll(membersToSave);
        }
        if (focusFamilyId != null) {
            branch.setFocusFamilyId(focusFamilyId);
            publicationRepository.save(branch);
        }

        rootPerson.setIsMountPoint(true);
        rootPerson.setTargetPublicationId(branch.getId());
        rootPerson.setTargetRootPersonId(newRootPersonDbId);
        personRepository.save(rootPerson);
        master.setUpdatedAt(java.time.LocalDateTime.now());
        publicationRepository.save(master);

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

        Map<String, com.genealogy.server.types.Person> people = new LinkedHashMap<>();
        Map<String, com.genealogy.server.types.FamilyUnit> families = new LinkedHashMap<>();
        String prefix = "branch_" + targetPubId + "_";
        treeLoader.loadMountSubtree(targetPubId, mountPerson.getTargetRootPersonId(), prefix, people, families, subject);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("publicationId", targetPubId);
        result.put("prefix", prefix);
        result.put("people", people);
        result.put("families", families);
        return result;
    }

    /**
     * 支谱侧提交归宗时不需要知道总谱 ID：反查哪个总谱的挂载节点正指向本支谱。
     * 找不到唯一挂载来源时明确失败，避免把修改提交到错误的总谱。
     */
    @Transactional(readOnly = true)
    public Map<String, Object> resolveMountSource(Long branchPubId) {
        publicationRepository.findById(branchPubId)
                .orElseThrow(() -> new NotFoundException("支谱不存在"));
        List<Person> mounts = personRepository.findByIsMountPointTrueAndTargetPublicationId(branchPubId);
        if (mounts.isEmpty()) {
            throw new NotFoundException("该族谱不是任何总谱的挂载支谱");
        }
        Map<Long, List<Person>> byMaster = new LinkedHashMap<>();
        for (Person mount : mounts) {
            byMaster.computeIfAbsent(mount.getPublicationId(), ignored -> new ArrayList<>()).add(mount);
        }
        if (byMaster.size() > 1) {
            throw new ConflictException("该支谱被多个总谱挂载，请指定总谱后再提交");
        }
        Map.Entry<Long, List<Person>> entry = byMaster.entrySet().iterator().next();
        if (entry.getValue().size() > 1) {
            throw new ConflictException("该支谱存在多个挂载节点，请先在总谱整理挂载关系");
        }
        Person mountPerson = entry.getValue().get(0);
        Publication master = publicationRepository.findById(entry.getKey())
                .orElseThrow(() -> new NotFoundException("总谱不存在"));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("masterPublicationId", master.getId());
        result.put("masterTitle", master.getTitle());
        result.put("mountPersonId", mountPerson.getPersonId());
        result.put("mountPersonName", mountPerson.getName());
        return result;
    }

    @Transactional
    public Map<String, Object> submitSyncRequest(Long branchPubId, Long masterPubId, String mountPersonId,
                                                 String summary, UserSubject submitter) {
        Publication branch = publicationRepository.findById(branchPubId)
                .orElseThrow(() -> new NotFoundException("支谱不存在"));
        Publication master = publicationRepository.findById(masterPubId)
                .orElseThrow(() -> new NotFoundException("总谱不存在"));
        Person mountPerson = mountPersonId == null || mountPersonId.isBlank()
                ? personRepository.findByIsMountPointTrueAndTargetPublicationId(branchPubId).stream()
                    .filter(person -> masterPubId.equals(person.getPublicationId()))
                    .findFirst()
                    .orElseThrow(() -> new NotFoundException("总谱挂载节点不存在"))
                : personRepository.findByPublicationIdAndPersonId(masterPubId, mountPersonId)
                    .orElseThrow(() -> new NotFoundException("总谱挂载节点不存在"));
        if (!Boolean.TRUE.equals(mountPerson.getIsMountPoint())
                || !branchPubId.equals(mountPerson.getTargetPublicationId())
                || mountPerson.getTargetRootPersonId() == null) {
            throw new BadRequestException("总谱节点未有效挂载当前支谱");
        }
        if (mountPerson.getId() != null) {
            personRepository.findByIdForUpdate(mountPerson.getId());
        }
        String resolvedMountPersonId = mountPerson.getPersonId();
        long targetRevision = branch.getRevision() != null ? branch.getRevision() : 0L;
        Optional<BranchSyncRequest> existing = syncRequestRepository
                .findFirstByBranchPublicationIdAndMasterPublicationIdAndMountPersonIdAndTargetRevisionAndStatusOrderByIdAsc(
                        branchPubId, masterPubId, resolvedMountPersonId, targetRevision, "PENDING");
        if (existing.isPresent()) {
            return toSyncMap(existing.get());
        }

        BranchSyncRequest req = new BranchSyncRequest();
        req.setMasterPublicationId(masterPubId);
        req.setMountPersonId(resolvedMountPersonId);
        req.setBranchPublicationId(branchPubId);
        req.setSubmittedByUserId(submitter.getUserId());
        req.setTargetRevision(targetRevision);
        req.setSummary(summary != null ? summary.trim() : null);
        req.setStatus("PENDING");
        BranchSyncRequest toSave = req;
        try {
            req = insertTransaction.execute(status -> syncRequestRepository.saveAndFlush(toSave));
        } catch (DataIntegrityViolationException e) {
            Optional<BranchSyncRequest> concurrent = syncRequestRepository
                    .findFirstByBranchPublicationIdAndMasterPublicationIdAndMountPersonIdAndTargetRevisionAndStatusOrderByIdAsc(
                            branchPubId, masterPubId, resolvedMountPersonId, targetRevision, "PENDING");
            if (concurrent.isPresent()) {
                return toSyncMap(concurrent.get());
            }
            throw new ConflictException("已存在待处理的同步请求");
        }
        return toSyncMap(req);
    }

    public List<Map<String, Object>> listSyncRequests(Long masterPubId) {
        return syncRequestRepository.findByMasterPublicationIdOrderByCreatedAtDesc(masterPubId).stream()
                .map(this::toSyncMap)
                .toList();
    }

    @Transactional
    public Map<String, Object> acceptSyncRequest(Long masterPubId, Long reqId, UserSubject reviewer) {
        return acceptSyncRequest(masterPubId, reqId, reviewer, false);
    }

    /**
     * @param forceOverwrite 仅在人工核对差异后由具备 MANAGE_ACCESS 的总谱主修人显式开启；
     *                       无基线或需要人工裁决时以支谱字段覆盖总谱，并继续记录审计日志。
     */
    @Transactional
    public Map<String, Object> acceptSyncRequest(Long masterPubId, Long reqId, UserSubject reviewer,
                                                 boolean forceOverwrite) {
        BranchSyncRequest req = syncRequestRepository.findById(reqId)
                .filter(item -> masterPubId.equals(item.getMasterPublicationId()))
                .orElseThrow(() -> new NotFoundException("同步申请不存在"));
        if ("ACCEPTED".equals(req.getStatus())) {
            return toSyncMap(req);
        }
        if (!"PENDING".equals(req.getStatus())) {
            throw new ConflictException("该同步申请已处理");
        }
        Publication master = publicationRepository.findWithOptimisticLockById(masterPubId)
                .orElseThrow(() -> new NotFoundException("总谱不存在"));
        Publication branch = publicationRepository.findWithOptimisticLockById(req.getBranchPublicationId())
                .orElseThrow(() -> new NotFoundException("支谱不存在"));
        long branchRevision = branch.getRevision() != null ? branch.getRevision() : 0L;
        if (branchRevision != req.getTargetRevision()) {
            throw new ConflictException("支谱在提交后已有修改，请提交最新修订版本");
        }
        Long requestBranchPublicationId = req.getBranchPublicationId();
        Person mount = personRepository.findByPublicationIdAndPersonId(masterPubId, req.getMountPersonId())
                .filter(person -> Boolean.TRUE.equals(person.getIsMountPoint())
                        && requestBranchPublicationId.equals(person.getTargetPublicationId())
                        && person.getTargetRootPersonId() != null)
                .orElseThrow(() -> new ConflictException("总谱挂载关系已变化，请核对后重新提交"));
        Person branchRoot = personRepository.findById(mount.getTargetRootPersonId())
                .filter(person -> requestBranchPublicationId.equals(person.getPublicationId()))
                .orElseThrow(() -> new ConflictException("支谱根人物不存在"));
        BranchMergeService.SubtreeResult subtree = branchMergeService.collectSubtreeIds(branch.getId(), branchRoot.getId());
        List<Person> sourcePeople = personRepository.findByPublicationId(branch.getId()).stream()
                .filter(person -> subtree.personDbIds().contains(person.getId())).toList();
        List<Family> sourceFamilies = familyRepository.findByPublicationId(branch.getId()).stream()
                .filter(family -> subtree.familyDbIds().contains(family.getId())).toList();
        Map<Long, List<FamilyMember>> sourceMembers = new HashMap<>();
        if (!sourceFamilies.isEmpty()) {
            for (FamilyMember member : familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(
                    sourceFamilies.stream().map(Family::getId).toList())) {
                sourceMembers.computeIfAbsent(member.getFamilyDbId(), ignored -> new ArrayList<>()).add(member);
            }
        }

        // 先解析所有引用，缺少任何成员就整体拒绝，避免写入半棵子树。
        for (Family family : sourceFamilies) {
            for (FamilyMember member : sourceMembers.getOrDefault(family.getId(), List.of())) {
                if (subtree.personDbIds().contains(member.getPersonDbId())) continue;
                throw new ConflictException("支谱家庭引用了挂载子树之外的人物，请先解除该外部关系");
            }
        }

        BranchMergeService.SubtreeResult masterSubtree = branchMergeService.collectSubtreeIds(masterPubId, mount.getId());
        Set<Long> masterSubtreePersonIds = masterSubtree != null ? masterSubtree.personDbIds() : Set.of();
        Set<Long> masterSubtreeFamilyIds = masterSubtree != null ? masterSubtree.familyDbIds() : Set.of();

        Map<Long, Long> syncedPersonIds = new HashMap<>();
        Map<String, String> resolvedPersonIds = new HashMap<>();
        // 字段级三方合并：总谱现值 = ours，支谱值 = theirs，分房/上次归宗时的基线 = base。
        // 仅单侧改动的字段自动并入；两侧都改且不一致的字段拒绝归宗并列出冲突，不静默覆盖总谱。
        Map<String, Map<String, String>> mergeBase = parseMergeBase(branch.getBranchBaseJson());
        Map<Long, Person> existingTargets = new HashMap<>();
        Map<Long, Map<String, String>> mergedFields = new HashMap<>();
        List<String> mergeConflicts = new ArrayList<>();
        for (Person source : sourcePeople) {
            Person existingTarget = null;
            if (source.getId().equals(branchRoot.getId())) {
                existingTarget = mount;
            } else {
                Optional<Person> found = personRepository.findByPublicationIdAndPersonId(masterPubId, source.getPersonId());
                if (found.isPresent() && (masterSubtreePersonIds.isEmpty() || masterSubtreePersonIds.contains(found.get().getId()))) {
                    existingTarget = found.get();
                }
            }
            if (existingTarget != null) {
                Map<String, String> base = mergeBase.get(source.getPersonId());
                boolean hasBase = base != null && !base.isEmpty();
                if (!hasBase && !forceOverwrite) {
                    throw new ConflictException("支谱缺少分房基线，无法自动合并总谱修改，请人工核对后再归宗");
                }
                existingTargets.put(source.getId(), existingTarget);
                mergedFields.put(source.getId(), planFieldMerge(source, existingTarget,
                        forceOverwrite ? Map.of() : base, mergeConflicts));
            }
        }
        if (!mergeConflicts.isEmpty()) {
            String detail = String.join("、", mergeConflicts.stream().limit(5).toList());
            String suffix = mergeConflicts.size() > 5 ? " 等共 " + mergeConflicts.size() + " 处" : "";
            throw new ConflictException("总谱与支谱同时修改了" + detail + suffix + "，请先在总谱或支谱中统一后再归宗");
        }
        Map<String, List<FamilyMember>> currentMasterMembersByFamilyId = loadFamilyMembersByFamilyId(masterPubId);
        Map<Long, String> branchPersonIds = personIdsByDbId(sourcePeople);
        Map<Long, String> masterPersonIds = personIdsByDbId(personRepository.findByPublicationId(masterPubId));
        for (Family source : sourceFamilies) {
            Optional<Family> existingFamily = familyRepository.findByPublicationIdAndFamilyId(masterPubId, source.getFamilyId());
            if (existingFamily.isEmpty() || (!masterSubtreeFamilyIds.isEmpty() && !masterSubtreeFamilyIds.contains(existingFamily.get().getId()))) {
                continue;
            }
            if (forceOverwrite) continue;
            Map<String, String> familyBase = mergeBase.get(FAMILY_BASE_PREFIX + source.getFamilyId());
            if (familyBase == null || familyBase.isEmpty()) {
                if (!forceOverwrite) {
                    throw new ConflictException("支谱缺少家庭关系基线，无法安全合并家庭「" + source.getFamilyId() + "」，请人工核对后再归宗");
                }
                continue;
            }
            String baseSignature = familyBase.get(FAMILY_MEMBERS_FIELD);
            String branchSignature = familyRelationSignature(sourceMembers.getOrDefault(source.getId(), List.of()), branchPersonIds,
                    source.getBranchMode());
            Family masterFamily = existingFamily.get();
            String masterSignature = familyRelationSignature(currentMasterMembersByFamilyId.getOrDefault(source.getFamilyId(), List.of()),
                    masterPersonIds, masterFamily.getBranchMode());
            boolean masterChanged = !Objects.equals(masterSignature, baseSignature);
            boolean branchChanged = !Objects.equals(branchSignature, baseSignature);
            if (masterChanged && branchChanged && !Objects.equals(masterSignature, branchSignature)) {
                mergeConflicts.add("家庭「" + source.getFamilyId() + "」的成员关系");
            } else if (masterChanged && !branchChanged) {
                mergeConflicts.add("家庭「" + source.getFamilyId() + "」的成员关系（总谱有未同步修改）");
            }
        }
        if (!mergeConflicts.isEmpty()) {
            String detail = String.join("、", mergeConflicts.stream().limit(5).toList());
            String suffix = mergeConflicts.size() > 5 ? " 等共 " + mergeConflicts.size() + " 处" : "";
            throw new ConflictException("总谱与支谱同时修改了" + detail + suffix + "，请先在总谱或支谱中统一后再归宗");
        }

        for (Person source : sourcePeople) {
            if (!source.getId().equals(branchRoot.getId()) && Boolean.TRUE.equals(source.getIsMountPoint())) {
                throw new BadRequestException("支谱包含嵌套挂载点，无法归宗同步，请先在支谱中处理其挂载关系");
            }
        }

        for (Person source : sourcePeople) {
            Person target;
            if (source.getId().equals(branchRoot.getId())) {
                // 分房时人物 personId 原样复制，归宗应更新总谱原人物，不能新建重复人物。
                target = mount;
            } else if (existingTargets.containsKey(source.getId())) {
                target = existingTargets.get(source.getId());
            } else {
                Optional<Person> existingTarget = personRepository.findByPublicationIdAndPersonId(masterPubId, source.getPersonId());
                String targetPersonId = existingTarget.isEmpty()
                        ? source.getPersonId()
                        : allocateUniqueSyncId("sync_" + branch.getId() + "_" + source.getPersonId(),
                                candidate -> personRepository.findByPublicationIdAndPersonId(masterPubId, candidate).isPresent());
                Person created = new Person();
                created.setPublicationId(masterPubId);
                created.setPersonId(targetPersonId);
                target = created;
            }
            resolvedPersonIds.put(source.getPersonId(), target.getPersonId());
            Map<String, String> merged = mergedFields.get(source.getId());
            if (merged != null) {
                applyFieldValues(target, merged);
            } else {
                copyPersonProfile(source, target);
            }
            if (!source.getId().equals(branchRoot.getId())) {
                target.setPrimaryParentFamilyId(source.getPrimaryParentFamilyId());
            }
            target = personRepository.save(target);
            syncPhoto(source, target);
            target = personRepository.save(target);
            syncedPersonIds.put(source.getId(), target.getId());
        }

        Map<String, String> resolvedFamilyIds = new HashMap<>();
        Set<Long> syncedFamilyDbIds = new HashSet<>();
        for (Family source : sourceFamilies) {
            Optional<Family> existingFamily = familyRepository.findByPublicationIdAndFamilyId(masterPubId, source.getFamilyId());
            Family target;
            if (existingFamily.isPresent() && (masterSubtreeFamilyIds.isEmpty() || masterSubtreeFamilyIds.contains(existingFamily.get().getId()))) {
                target = existingFamily.get();
            } else {
                String targetFamilyId = existingFamily.isEmpty()
                        ? source.getFamilyId()
                        : allocateUniqueSyncId("sync_" + branch.getId() + "_" + source.getFamilyId(),
                                candidate -> familyRepository.findByPublicationIdAndFamilyId(masterPubId, candidate).isPresent());
                Family created = new Family();
                created.setPublicationId(masterPubId);
                created.setFamilyId(targetFamilyId);
                target = created;
            }
            resolvedFamilyIds.put(source.getFamilyId(), target.getFamilyId());
            target.setBranchMode(source.getBranchMode());
            target = familyRepository.save(target);
            syncedFamilyDbIds.add(target.getId());
            familyMemberRepository.deleteByFamilyDbId(target.getId());
            for (FamilyMember sourceMember : sourceMembers.getOrDefault(source.getId(), List.of())) {
                FamilyMember targetMember = new FamilyMember();
                targetMember.setFamilyDbId(target.getId());
                targetMember.setPersonDbId(syncedPersonIds.get(sourceMember.getPersonDbId()));
                targetMember.setRole(sourceMember.getRole());
                targetMember.setRelationType(sourceMember.getRelationType());
                targetMember.setSortOrder(sourceMember.getSortOrder());
                familyMemberRepository.save(targetMember);
            }
        }

        // 修正新生成或重映射的 primaryParentFamilyId
        for (Person source : sourcePeople) {
            if (!source.getId().equals(branchRoot.getId()) && source.getPrimaryParentFamilyId() != null) {
                String mappedFamilyId = resolvedFamilyIds.get(source.getPrimaryParentFamilyId());
                Long targetDbId = syncedPersonIds.get(source.getId());
                if (targetDbId != null) {
                    personRepository.findById(targetDbId).ifPresent(p -> {
                        if (!Objects.equals(p.getPrimaryParentFamilyId(), mappedFamilyId)) {
                            p.setPrimaryParentFamilyId(mappedFamilyId);
                            personRepository.save(p);
                        }
                    });
                }
            }
        }

        // 清理总谱子树中已被支系删除的家庭与人物
        Set<Long> syncedTargetPersonDbIds = new HashSet<>(syncedPersonIds.values());
        for (Long oldFamilyDbId : masterSubtreeFamilyIds) {
            if (!syncedFamilyDbIds.contains(oldFamilyDbId)) {
                familyMemberRepository.deleteByFamilyDbId(oldFamilyDbId);
                familyRepository.deleteById(oldFamilyDbId);
            }
        }
        for (Long oldPersonDbId : masterSubtreePersonIds) {
            if (!oldPersonDbId.equals(mount.getId()) && !syncedTargetPersonDbIds.contains(oldPersonDbId)) {
                photoService.deletePhotosForPersons(List.of(oldPersonDbId));
                personRepository.deleteById(oldPersonDbId);
            }
        }

        // @Version 自动递增并校验乐观锁；任何冲突或写入失败都回滚申请及全部实体。
        master.setRevision((master.getRevision() != null ? master.getRevision() : 0L) + 1);
        publicationRepository.save(master);
        // 本次合并结果同时成为支谱侧的合并基线，下次归宗以「支谱未再改动」为基准。
        branch.setBranchBaseJson(serializeMergeBase(sourcePeople, sourceFamilies, sourceMembers, sourcePeople));
        publicationRepository.save(branch);
        try {
            publicationRepository.flush();
        } catch (ObjectOptimisticLockingFailureException e) {
            throw new ConflictException("总谱已被其他操作修改，请刷新后重试");
        }
        req.setStatus("ACCEPTED");
        req.setAcceptedRevision(req.getTargetRevision());
        req.setReviewedByUserId(reviewer.getUserId());
        req = syncRequestRepository.save(req);
        return toSyncMap(req);
    }

    private void copyPersonProfile(Person source, Person target) {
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
        normalizeDeceased(target);
    }

    private Map<String, String> fieldValues(Person person) {
        Map<String, String> values = new LinkedHashMap<>();
        values.put("name", person.getName());
        values.put("gender", person.getGender());
        values.put("birth", person.getBirth());
        values.put("death", person.getDeath());
        values.put("birthYear", person.getBirthYear() == null ? null : String.valueOf(person.getBirthYear()));
        values.put("deathYear", person.getDeathYear() == null ? null : String.valueOf(person.getDeathYear()));
        values.put("birthCalendar", person.getBirthCalendar());
        values.put("deathCalendar", person.getDeathCalendar());
        values.put("deceased", person.getDeceased() == null ? null : String.valueOf(person.getDeceased()));
        values.put("age", person.getAge());
        values.put("titleName", person.getTitleName());
        values.put("clan", person.getClan());
        values.put("note", person.getNote());
        values.put("highlightRole", person.getHighlightRole());
        return values;
    }

    private void applyFieldValues(Person target, Map<String, String> values) {
        target.setName(values.get("name"));
        target.setGender(values.get("gender"));
        target.setBirth(values.get("birth"));
        target.setDeath(values.get("death"));
        target.setBirthYear(parseInteger(values.get("birthYear")));
        target.setDeathYear(parseInteger(values.get("deathYear")));
        target.setBirthCalendar(values.get("birthCalendar"));
        target.setDeathCalendar(values.get("deathCalendar"));
        target.setDeceased(values.get("deceased") == null ? null : Boolean.valueOf(values.get("deceased")));
        target.setAge(values.get("age"));
        target.setTitleName(values.get("titleName"));
        target.setClan(values.get("clan"));
        target.setNote(values.get("note"));
        target.setHighlightRole(values.get("highlightRole"));
        normalizeDeceased(target);
    }

    private void normalizeDeceased(Person target) {
        if (DataValidationService.hasDeathInfo(target.getDeath(), target.getDeathYear(), target.getDeathCalendar())) {
            target.setDeceased(true);
        }
    }

    private Integer parseInteger(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Integer.valueOf(value);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String fieldLabel(String field) {
        return switch (field) {
            case "name" -> "姓名";
            case "gender" -> "性别";
            case "birth" -> "出生日期";
            case "death" -> "去世日期";
            case "birthYear" -> "出生年";
            case "deathYear" -> "去世年";
            case "birthCalendar" -> "出生历法";
            case "deathCalendar" -> "去世历法";
            case "deceased" -> "是否已故";
            case "age" -> "年龄";
            case "titleName" -> "称谓";
            case "clan" -> "宗族";
            case "note" -> "备注";
            case "highlightRole" -> "高亮角色";
            default -> field;
        };
    }

    /**
     * 计算归宗时目标人物应取的字段值，不直接写入实体；双侧都改且不一致的字段记入 conflicts。
     * 返回 null 表示该人物没有基线（分房前的旧支谱），沿用整体覆盖的旧行为。
     */
    private Map<String, String> planFieldMerge(Person source, Person target, Map<String, String> base,
                                               List<String> conflicts) {
        Map<String, String> theirs = fieldValues(source);
        Map<String, String> ours = fieldValues(target);
        Map<String, String> merged = new LinkedHashMap<>(ours);
        boolean hasBase = base != null && !base.isEmpty();
        for (String field : MERGE_FIELDS) {
            String o = ours.get(field);
            String t = theirs.get(field);
            if (Objects.equals(o, t)) continue;
            if (!hasBase || Objects.equals(o, base.get(field))) {
                // 总谱未改（或没有基线可比）→ 采用支谱的改动
                merged.put(field, t);
                continue;
            }
            if (Objects.equals(t, base.get(field))) {
                // 只有总谱改过 → 保留总谱值
                continue;
            }
            conflicts.add("人物「" + target.getName() + "」的「" + fieldLabel(field) + "」字段");
        }
        return merged;
    }

    private String serializeMergeBase(List<Person> persons, List<Family> families,
                                      Map<Long, List<FamilyMember>> membersByFamily, List<Person> people) {
        Map<String, Map<String, String>> snapshot = new LinkedHashMap<>();
        for (Person person : persons) {
            snapshot.put(person.getPersonId(), fieldValues(person));
        }
        Map<Long, String> personIds = personIdsByDbId(people);
        for (Family family : families) {
            Map<String, String> familySnapshot = new LinkedHashMap<>();
            familySnapshot.put(FAMILY_MEMBERS_FIELD,
                    familyRelationSignature(membersByFamily.getOrDefault(family.getId(), List.of()), personIds, family.getBranchMode()));
            familySnapshot.put(FAMILY_MODE_FIELD, family.getBranchMode());
            snapshot.put(FAMILY_BASE_PREFIX + family.getFamilyId(), familySnapshot);
        }
        try {
            return MERGE_BASE_MAPPER.writeValueAsString(snapshot);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("无法序列化分房基线快照", e);
        }
    }

    private Map<String, List<FamilyMember>> loadFamilyMembersByFamilyId(Long publicationId) {
        Map<String, Family> familiesByDbId = new HashMap<>();
        for (Family family : familyRepository.findByPublicationId(publicationId)) {
            familiesByDbId.put(String.valueOf(family.getId()), family);
        }
        Map<String, List<FamilyMember>> result = new HashMap<>();
        if (!familiesByDbId.isEmpty()) {
            for (FamilyMember member : familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(
                    familiesByDbId.values().stream().map(Family::getId).toList())) {
                Family family = familiesByDbId.get(String.valueOf(member.getFamilyDbId()));
                if (family != null) result.computeIfAbsent(family.getFamilyId(), ignored -> new ArrayList<>()).add(member);
            }
        }
        return result;
    }

    private Map<Long, String> personIdsByDbId(List<Person> people) {
        Map<Long, String> personIds = new HashMap<>();
        for (Person person : people) personIds.put(person.getId(), person.getPersonId());
        return personIds;
    }

    private String familyRelationSignature(List<FamilyMember> members, Map<Long, String> personIds, String branchMode) {
        List<String> entries = new ArrayList<>();
        for (FamilyMember member : members) {
            String personId = personIds.get(member.getPersonDbId());
            if (personId == null) continue;
            entries.add(personId + "|" + Objects.toString(member.getRole(), "") + "|"
                    + Objects.toString(member.getRelationType(), "") + "|" + Objects.toString(member.getSortOrder(), "0"));
        }
        Collections.sort(entries);
        return Objects.toString(branchMode, "") + "#" + String.join(";", entries);
    }

    private Map<String, Map<String, String>> parseMergeBase(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            Map<String, Map<String, String>> parsed = MERGE_BASE_MAPPER.readValue(json, MERGE_BASE_TYPE);
            return parsed == null ? Map.of() : parsed;
        } catch (JsonProcessingException e) {
            // 无法解析的基线按“无基线”处理，退回旧的整体覆盖语义，避免历史数据把归宗彻底锁死。
            return Map.of();
        }
    }

    private void syncPhoto(Person source, Person target) {
        Long previousPhotoId = target.getPhotoId();
        if (source.getPhotoId() == null) {
            target.setPhotoId(null);
        } else {
            Photo cloned = photoService.clonePhotoForPerson(source.getPhotoId(), target.getId());
            if (cloned == null) {
                throw new ConflictException("人物照片不存在，无法完成归宗");
            }
            target.setPhotoId(cloned.getId());
        }
        if (previousPhotoId != null && !previousPhotoId.equals(target.getPhotoId())) {
            photoService.deletePhotoForPerson(previousPhotoId, target.getId());
        }
    }

    @Transactional
    public Map<String, Object> rejectSyncRequest(Long masterPubId, Long reqId, UserSubject reviewer) {
        BranchSyncRequest req = syncRequestRepository.findById(reqId)
                .filter(item -> masterPubId.equals(item.getMasterPublicationId()))
                .orElseThrow(() -> new NotFoundException("同步申请不存在"));
        if (!"PENDING".equals(req.getStatus())) {
            throw new ConflictException("该同步申请已处理");
        }
        req.setStatus("REJECTED");
        req.setReviewedByUserId(reviewer.getUserId());
        req = syncRequestRepository.save(req);
        return toSyncMap(req);
    }

    private String allocateUniqueSyncId(String baseId, java.util.function.Predicate<String> exists) {
        String candidate = baseId;
        int suffix = 2;
        while (exists.test(candidate)) {
            candidate = baseId + "_" + suffix++;
        }
        return candidate;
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
        normalizeDeceased(p);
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
