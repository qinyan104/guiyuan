package com.genealogy.server.service;

import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.auth.AccessSubject;
import com.genealogy.server.dto.PublicationPatchRequest;
import com.genealogy.server.dto.PublicationDetailResponse;
import com.genealogy.server.dto.PublicationListResponse;
import com.genealogy.server.dto.UpdatePersonRequest;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.exception.PersonVersionConflictException;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.PublicationShareLinkRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class PublicationService {

    private static final Logger log = LoggerFactory.getLogger(PublicationService.class);
    static final String FEDERATED_ID_PREFIX = "branch_";

    private final PublicationRepository publicationRepository;
    private final PersonRepository personRepository;
    private final FamilyRepository familyRepository;
    private final FamilyMemberRepository familyMemberRepository;
    private final PhotoRepository photoRepository;
    private final PublicationAccessRepository publicationAccessRepository;
    private final PublicationShareLinkRepository shareLinkRepository;
    private final PhotoService photoService;
    private final PersonDiffService personDiffService;
    private final BranchMergeService branchMergeService;
    private final PublicationQueryService queryService;
    private final PublicationPersonWriter personWriter;
    private final PublicationCleanupService cleanupService;

    public record SaveResult(Long newRevision, String personDiff, Long personVersion,
                             Map<String, Long> personVersions) {
        public SaveResult(Long newRevision, String personDiff) {
            this(newRevision, personDiff, null, null);
        }

        public SaveResult(Long newRevision, String personDiff, Long personVersion) {
            this(newRevision, personDiff, personVersion, null);
        }
    }

    public PublicationService(PublicationRepository publicationRepository, PersonRepository personRepository,
                              FamilyRepository familyRepository, FamilyMemberRepository familyMemberRepository,
                              PhotoRepository photoRepository,
                              PublicationAccessRepository publicationAccessRepository,
                              PublicationShareLinkRepository shareLinkRepository,
                              PhotoService photoService,
                              PersonDiffService personDiffService,
                              BranchMergeService branchMergeService,
                              PublicationQueryService queryService,
                              PublicationPersonWriter personWriter,
                              PublicationCleanupService cleanupService) {
        this.publicationRepository = publicationRepository;
        this.personRepository = personRepository;
        this.familyRepository = familyRepository;
        this.familyMemberRepository = familyMemberRepository;
        this.photoRepository = photoRepository;
        this.publicationAccessRepository = publicationAccessRepository;
        this.shareLinkRepository = shareLinkRepository;
        this.photoService = photoService;
        this.personDiffService = personDiffService;
        this.branchMergeService = branchMergeService;
        this.queryService = queryService;
        this.personWriter = personWriter;
        this.cleanupService = cleanupService;
    }

    /** @deprecated use {@link SaveResult#personDiff()} from updatePublication/updatePerson instead */
    @Deprecated
    public String getLastPersonDiff() { return personDiffService.getLastPersonDiff(); }

    private void verifyRevision(Publication publication, Long expectedRevision) {
        long clientRevision = expectedRevision == null ? -1L : expectedRevision;
        long serverRevision = publication.getRevision() == null ? 0L : publication.getRevision();
        if (clientRevision != serverRevision) {
            throw new ConflictException("数据已过期，请刷新页面。");
        }
    }

    private void markPublicationUpdated(Publication publication) {
        // 子实体变更也必须触发根实体的 @Version；相同时间戳不能让 Hibernate 跳过更新。
        java.time.LocalDateTime now = java.time.LocalDateTime.now();
        publication.setUpdatedAt(now.equals(publication.getUpdatedAt()) ? now.plusNanos(1) : now);
    }
    /**
     * @see PublicationQueryService#listPublications(Long)
     */
    public List<PublicationListResponse> listPublications(Long userId) {
        return queryService.listPublications(userId);
    }

    /**
     * @see PublicationQueryService#loadPublication(Long)
     */
    public PublicationDetailResponse loadPublication(Long publicationId) {
        return queryService.loadPublication(publicationId);
    }

    public PublicationDetailResponse loadPublication(Long publicationId, AccessSubject subject) {
        return queryService.loadPublication(publicationId, subject);
    }

    public PublicationDetailResponse loadPublication(Long publicationId, AccessSubject subject, boolean expandMounts) {
        return queryService.loadPublication(publicationId, subject, expandMounts);
    }

    /**
     * @see PublicationQueryService#getPublicationRevision(Long)
     */
    public long getPublicationRevision(Long publicationId) {
        return queryService.getPublicationRevision(publicationId);
    }


    @Transactional
    public Long createPublication(Long userId, String title, String subtitle,
                                  PublicationData publicationData, String settingsJson,
                                  String infoJson) {
        PublicationData localPublicationData = localPublicationData(publicationData);
        Publication publication = new Publication();
        publication.setUserId(userId);
        publication.setTitle(title != null ? title : "Untitled publication");
        publication.setSubtitle(subtitle != null ? subtitle : "");
        publication.setSettingsJson(settingsJson);
        publication.setPublicationInfoJson(infoJson);
        String focusFamilyId = localPublicationData.focusFamilyId();
        publication.setFocusFamilyId(isFederatedId(focusFamilyId) ? null : focusFamilyId);
        publication = publicationRepository.save(publication);

        PublicationAccess ownerAccess = new PublicationAccess();
        ownerAccess.setPublicationId(publication.getId());
        ownerAccess.setUserId(userId);
        ownerAccess.setRole("OWNER");
        ownerAccess.setCreatedBy(userId);
        publicationAccessRepository.save(ownerAccess);

        personWriter.savePersonsAndFamilies(publication.getId(), localPublicationData,
                List.of(), List.of(), true);
        return publication.getId();
    }

    @Transactional
    public SaveResult updatePublication(Long publicationId, Long expectedRevision, String title, String subtitle,
                                  PublicationData publicationData, String settingsJson,
                                  String infoJson) {
        PublicationData localPublicationData = localPublicationData(publicationData);
        Publication publication = publicationRepository.findById(publicationId)
                .orElseThrow(() -> new NotFoundException("Publication not found"));

        verifyRevision(publication, expectedRevision);

        if (title != null) {
            publication.setTitle(title);
        }
        if (subtitle != null) {
            publication.setSubtitle(subtitle);
        }
        publication.setSettingsJson(settingsJson);
        publication.setPublicationInfoJson(infoJson);
        String focusFamilyId = localPublicationData.focusFamilyId();
        if (!isFederatedId(focusFamilyId)) {
            publication.setFocusFamilyId(focusFamilyId);
        }
        markPublicationUpdated(publication);
        publicationRepository.save(publication);

        List<Person> existingPersons = personRepository.findByPublicationId(publicationId);
        Map<String, Person> dbPersonCache = new HashMap<>();
        for (Person person : existingPersons) {
            dbPersonCache.put(person.getPersonId(), person);
        }

        PublicationData document = localPublicationData;
        String diff = personDiffService.computePersonDiff(document.people(), dbPersonCache);

        personWriter.savePersonsAndFamilies(
                publicationId,
                document,
                existingPersons,
                familyRepository.findByPublicationId(publicationId),
                false, Math.incrementExact(expectedRevision)
        );
        publicationRepository.flush();

        return new SaveResult(publication.getRevision(), diff, null,
                collectPersonVersions(publicationId, document.people().keySet()));
    }

    /**
     * 收集本次写入涉及的人物在落库后的行级版本。
     *
     * <p>整份保存与增量保存都会经过 ORM 写入，{@code @PreUpdate} 会把被改动人物的
     * {@code row_version} 递增；前端如果还在用旧值做 CAS，紧接着的单人原子保存会
     * 自己把自己顶成 409。因此在返回里带上真实版本，前端据此刷新令牌。
     *
     * <p>查询走一次 {@code findByPublicationId}：这些实体本来就在当前持久化上下文里，
     * 返回的是同一个受管实例，拿到的是 flush 之后的最新版本号。联邦挂载人物只读，跳过。
     */
    private Map<String, Long> collectPersonVersions(Long publicationId, Collection<String> personIds) {
        Map<String, Long> versions = new LinkedHashMap<>();
        if (personIds == null || personIds.isEmpty()) {
            return versions;
        }
        for (Person person : personRepository.findByPublicationId(publicationId)) {
            if (!personIds.contains(person.getPersonId())) continue;
            if (isFederatedId(person.getPersonId())) continue;
            if (person.getRowVersion() == null) continue;
            versions.put(person.getPersonId(), person.getRowVersion());
        }
        return versions;
    }

    /**
     * 增量更新族谱：只写入补丁中的人员/家庭，并删除显式声明删除的实体。
     *
     * <p>校验在「数据库当前状态 + 补丁」合并出的完整视图上执行，
     * 因此引用完整性、主父母家庭与环状世系的约束与整份保存完全一致，
     * 而网络传输量与数据库写入量只与本次实际改动相关。
     *
     * @param settingsJson 版式设置 JSON；null 表示不修改
     * @param infoJson     族谱信息 JSON；null 表示不修改
     */
    @Transactional
    public SaveResult patchPublication(Long publicationId, PublicationPatchRequest patch,
                                       String settingsJson, String infoJson) {
        Publication publication = publicationRepository.findById(publicationId)
                .orElseThrow(() -> new NotFoundException("Publication not found"));

        verifyRevision(publication, patch.getRevision());

        List<Person> existingPersons = personRepository.findByPublicationId(publicationId);
        List<Family> existingFamilies = familyRepository.findByPublicationId(publicationId);
        Map<Long, List<FamilyMember>> membersByFamilyDbId = PublicationPatchMerger.groupByFamily(
                existingFamilies.isEmpty()
                        ? List.of()
                        : familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(
                                existingFamilies.stream().map(Family::getId).toList()));

        PublicationData merged = PublicationPatchMerger.merge(
                existingPersons, existingFamilies, membersByFamilyDbId, patch);
        personWriter.validatePublicationData(merged);

        Map<String, Person> dbPersonCache = new HashMap<>();
        for (Person person : existingPersons) {
            dbPersonCache.put(person.getPersonId(), person);
        }
        String diff = personDiffService.computePersonDiff(merged.people(), dbPersonCache);

        personWriter.applyPatch(
                publicationId,
                patch.getPeople(),
                patch.getFamilies(),
                patch.getDeletedPersonIds(),
                patch.getDeletedFamilyIds(),
                existingPersons,
                existingFamilies,
                false, Math.incrementExact(patch.getRevision())
        );

        if (patch.getTitle() != null) {
            publication.setTitle(patch.getTitle());
        }
        if (patch.getSubtitle() != null) {
            publication.setSubtitle(patch.getSubtitle());
        }
        if (settingsJson != null) {
            publication.setSettingsJson(settingsJson);
        }
        if (infoJson != null) {
            publication.setPublicationInfoJson(infoJson);
        }
        if (patch.getFocusFamilyId() != null && !isFederatedId(patch.getFocusFamilyId())) {
            String focusFamilyId = patch.getFocusFamilyId().isBlank() ? null : patch.getFocusFamilyId();
            publication.setFocusFamilyId(focusFamilyId);
        }
        markPublicationUpdated(publication);
        publicationRepository.save(publication);
        publicationRepository.flush();

        return new SaveResult(publication.getRevision(), diff, null,
                collectPersonVersions(publicationId, patch.getPeople().keySet()));
    }

    @Transactional
    public void deletePublication(Long publicationId) {
        if (personRepository.existsByIsMountPointTrueAndTargetPublicationId(publicationId)) {
            throw new ConflictException("该支谱正被总谱挂载引用，请先解绑后再删除");
        }
        shareLinkRepository.deleteByPublicationId(publicationId);
        publicationAccessRepository.deleteByPublicationId(publicationId);
        cleanupService.cleanupAuxiliaryRecords(publicationId);
        familyMemberRepository.deleteByPublicationId(publicationId);
        familyRepository.deleteByPublicationId(publicationId);
        photoService.deletePhotosForPublication(publicationId);
        personRepository.deleteByPublicationId(publicationId);
        publicationRepository.deleteById(publicationId);
    }

    @Transactional
    public SaveResult updatePerson(Long publicationId, Long expectedRevision, String personId, UpdatePersonRequest data) {
        Publication publication = publicationRepository.findById(publicationId)
                .orElseThrow(() -> new NotFoundException("Publication not found"));

        // 传了人物行级版本就只锁这一个人物：远亲的编辑推进 publication.revision 不再导致冲突。
        Long expectedPersonVersion = data.getExpectedPersonVersion();
        boolean personLevel = expectedPersonVersion != null;
        if (!personLevel) {
            verifyRevision(publication, expectedRevision);
        }

        if (isFederatedId(personId)) {
            throw new BadRequestException("挂载分支人物为只读，请进入来源族谱编辑。");
        }

        Person person = (personLevel
                ? personRepository.findByPublicationIdAndPersonIdForUpdate(publicationId, personId)
                : personRepository.findByPublicationIdAndPersonId(publicationId, personId))
                .orElseThrow(() -> new NotFoundException("Person not found"));

        if (personLevel && expectedPersonVersion != currentPersonVersion(person)) {
            throw new PersonVersionConflictException(personConflictPayload(personId, person));
        }

        String diff = personDiffService.computeSinglePersonDiff(person, data, personId);

        if (data.hasField("name")) {
            person.setName(data.getName());
        }
        if (data.hasField("gender")) {
            person.setGender(data.getGender());
        }
        if (data.hasField("birth")) {
            person.setBirth(data.getBirth());
        }
        if (data.hasField("death")) {
            person.setDeath(data.getDeath());
        }
        if (data.hasField("birthYear")) {
            person.setBirthYear(parseOptionalYear(data.getBirthYear(), "birthYear"));
        }
        if (data.hasField("deathYear")) {
            person.setDeathYear(parseOptionalYear(data.getDeathYear(), "deathYear"));
        }
        if (data.hasField("birthCalendar")) {
            person.setBirthCalendar(normalizeOptionalCalendar(data.getBirthCalendar(), "birthCalendar"));
        }
        if (data.hasField("deathCalendar")) {
            person.setDeathCalendar(normalizeOptionalCalendar(data.getDeathCalendar(), "deathCalendar"));
        }
        if (data.hasField("deceased")) {
            person.setDeceased(data.getDeceased());
        }
        // 非空死亡日期/年份/历法统一归一化为已故，避免不变量分裂。
        if (DataValidationService.hasDeathInfo(person.getDeath(), person.getDeathYear(), person.getDeathCalendar())) {
            person.setDeceased(true);
        }
        var validationPerson = com.genealogy.server.types.Person.builder().name(person.getName())
                .birth(person.getBirth()).death(person.getDeath()).deceased(person.getDeceased()).build();
        DataValidationService.validatePersonDates(validationPerson);
        DataValidationService.validatePersonLifeStatus(validationPerson);
        if (data.hasField("age")) {
            person.setAge(data.getAge());
        }
        if (data.hasField("titleName")) {
            person.setTitleName(data.getTitleName());
        }
        if (data.hasField("clan")) {
            person.setClan(data.getClan());
        }
        if (data.hasField("note")) {
            person.setNote(data.getNote());
        }
        if (data.hasField("highlightRole")) {
            person.setHighlightRole(data.getHighlightRole());
        }
        personWriter.applyMountPointMetadata(person, data.getIsMountPoint(), data.getMountPointTarget(),
                data.getTargetPublicationId(), data.getTargetRootPersonId());

        if (data.hasField("avatarUrl")) {
            Long previousPhotoId = person.getPhotoId();
            String avatarUrl = data.getAvatarUrl();
            if (avatarUrl == null || avatarUrl.isEmpty()) {
                person.setPhotoId(null);
            } else {
                Long photoId = photoService.handlePersonAvatar(person.getId(), avatarUrl, false);
                if (photoId != null) {
                    person.setPhotoId(photoId);
                }
            }
            if (previousPhotoId != null && !previousPhotoId.equals(person.getPhotoId())) {
                photoService.deletePhotoForPerson(previousPhotoId, person.getId());
            }
        }

        personRepository.save(person);

        if (person.getPhotoId() != null) {
            final Long personDbId = person.getId();
            photoRepository.findPersonDbIdById(person.getPhotoId()).ifPresent(ownerId -> {
                if (!personDbId.equals(ownerId)) {
                    photoRepository.updatePersonDbId(person.getPhotoId(), personDbId);
                }
            });
        }

        if (personLevel) {
            // @PreUpdate 已递增 row_version；先落库，再用原子自增推进整谱修订号。
            // 不能在这里碰 publication 实体：脏写会让 JPA 拿旧 version 去 UPDATE，重新变成粗粒度冲突。
            personRepository.flush();
            if (publicationRepository.bumpRevision(publicationId) == 0) {
                throw new NotFoundException("Publication not found");
            }
            Long newRevision = publicationRepository.findRevisionValueById(publicationId).orElse(null);
            return new SaveResult(newRevision, diff, currentPersonVersion(person));
        }
        markPublicationUpdated(publication);
        publication = publicationRepository.save(publication);
        publicationRepository.flush();
        return new SaveResult(publication.getRevision(), diff, currentPersonVersion(person));
    }

    private static long currentPersonVersion(Person person) {
        return person.getRowVersion() == null ? 0L : person.getRowVersion();
    }

    /** 冲突响应携带最新人物快照，前端可直接提示并比对而无需整谱重载。 */
    private Map<String, Object> personConflictPayload(String personId, Person person) {
        var snapshot = com.genealogy.server.types.Person.builder()
                .id(personId).dbId(person.getId()).name(person.getName()).gender(person.getGender());
        if (person.getBirth() != null) snapshot.birth(person.getBirth());
        if (person.getDeath() != null) snapshot.death(person.getDeath());
        if (person.getBirthYear() != null) snapshot.birthYear(person.getBirthYear());
        if (person.getDeathYear() != null) snapshot.deathYear(person.getDeathYear());
        if (person.getBirthCalendar() != null) snapshot.birthCalendar(person.getBirthCalendar());
        if (person.getDeathCalendar() != null) snapshot.deathCalendar(person.getDeathCalendar());
        if (person.getDeceased() != null) snapshot.deceased(person.getDeceased());
        if (person.getAge() != null) snapshot.age(person.getAge());
        if (person.getTitleName() != null) snapshot.titleName(person.getTitleName());
        if (person.getClan() != null) snapshot.clan(person.getClan());
        if (person.getNote() != null) snapshot.note(person.getNote());
        if (person.getHighlightRole() != null) snapshot.highlightRole(person.getHighlightRole());
        if (person.getPhotoId() != null) snapshot.avatarUrl("/api/photos/" + person.getPhotoId());
        snapshot.rowVersion(currentPersonVersion(person));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("personId", personId);
        payload.put("personVersion", currentPersonVersion(person));
        payload.put("person", snapshot.build());
        return payload;
    }

    @Transactional
    public void mergeBranch(Long masterPubId, String mountPointPersonId, UserSubject subject) {
        branchMergeService.mergeBranch(masterPubId, mountPointPersonId, subject);
        Publication publication = publicationRepository.findById(masterPubId)
                .orElseThrow(() -> new NotFoundException("Publication not found"));
        publication.setRevision((publication.getRevision() == null ? 0L : publication.getRevision()) + 1);
        publicationRepository.save(publication);
    }

    @Transactional
    public Long updatePublicationMetadata(Long publicationId, Long expectedRevision, String title, String subtitle, String infoJson) {
        Publication publication = publicationRepository.findById(publicationId)
                .orElseThrow(() -> new NotFoundException("Publication not found"));

        verifyRevision(publication, expectedRevision);

        if (title != null) {
            publication.setTitle(title);
        }
        if (subtitle != null) {
            publication.setSubtitle(subtitle);
        }
        publication.setPublicationInfoJson(infoJson);
        markPublicationUpdated(publication);
        publicationRepository.save(publication);
        publicationRepository.flush();
        return publication.getRevision();
    }

    private PublicationData localPublicationData(PublicationData data) {
        return data.withEntities(filterFederatedEntries(data.people()), filterFederatedEntries(data.families()));
    }

    private <T> Map<String, T> filterFederatedEntries(Map<String, T> entries) {
        if (entries == null) return null;
        Map<String, T> localEntries = new LinkedHashMap<>();
        entries.forEach((id, value) -> {
            if (!isFederatedId(id)) localEntries.put(id, value);
        });
        return localEntries;
    }

    static boolean isFederatedId(String id) {
        return id != null && id.startsWith(FEDERATED_ID_PREFIX);
    }

    public BranchMergeService.SubtreeResult collectSubtreeIds(Long rootPersonDbId) {
        return branchMergeService.collectSubtreeIds(rootPersonDbId);
    }

    /**
     * 校验整谱/补丁提交中的挂载点目标：禁止自挂载，新增或变更挂载目标时必须通过目标族谱权限校验且目标人物真实存在。
     */
    public void requireAuthorizedMountTargets(Long sourcePublicationId,
                                              Map<String, com.genealogy.server.types.Person> people,
                                              java.util.function.Consumer<Long> targetAccessVerifier) {
        if (people == null || people.isEmpty()) {
            return;
        }
        Map<String, Person> existingByPersonId = null;
        for (Map.Entry<String, com.genealogy.server.types.Person> entry : people.entrySet()) {
            String personId = entry.getKey();
            com.genealogy.server.types.Person person = entry.getValue();
            if (person == null || !Boolean.TRUE.equals(person.isMountPoint()) || isFederatedId(personId)) {
                continue;
            }
            if (existingByPersonId == null && sourcePublicationId != null) {
                existingByPersonId = new HashMap<>();
                for (Person existing : personRepository.findByPublicationId(sourcePublicationId)) {
                    existingByPersonId.put(existing.getPersonId(), existing);
                }
            }
            Person existing = existingByPersonId == null ? null : existingByPersonId.get(personId);
            verifySingleMountTarget(
                    sourcePublicationId,
                    existing,
                    person.mountPointTarget(),
                    person.targetPublicationId(),
                    person.targetRootPersonId(),
                    targetAccessVerifier
            );
        }
    }

    /**
     * 校验单人更新提交中的挂载点目标。
     */
    public void requireAuthorizedMountTarget(Long sourcePublicationId,
                                             String personId,
                                             Boolean mountPoint,
                                             com.genealogy.server.types.MountPointTarget target,
                                             Long flatPublicationId,
                                             Long flatRootPersonId,
                                             java.util.function.Consumer<Long> targetAccessVerifier) {
        if (!Boolean.TRUE.equals(mountPoint)) {
            return;
        }
        Person existing = (sourcePublicationId == null || personId == null)
                ? null
                : personRepository.findByPublicationIdAndPersonId(sourcePublicationId, personId).orElse(null);
        verifySingleMountTarget(
                sourcePublicationId,
                existing,
                target,
                flatPublicationId,
                flatRootPersonId,
                targetAccessVerifier
        );
    }

    private void verifySingleMountTarget(Long sourcePublicationId,
                                         Person existing,
                                         com.genealogy.server.types.MountPointTarget target,
                                         Long flatPublicationId,
                                         Long flatRootPersonId,
                                         java.util.function.Consumer<Long> targetAccessVerifier) {
        Long targetPubId = target == null ? null : target.publicationId();
        Long targetRootId = target == null ? null : target.rootPersonId();
        if (targetPubId == null) targetPubId = flatPublicationId;
        if (targetRootId == null) targetRootId = flatRootPersonId;
        if (targetPubId == null || targetRootId == null) {
            throw new BadRequestException("挂载点必须提供有效的目标族谱 ID 和目标根人物 ID");
        }
        if (sourcePublicationId != null && sourcePublicationId.equals(targetPubId)) {
            throw new BadRequestException("不能将族谱挂载到自身");
        }
        boolean unchangedExistingMount = existing != null
                && Boolean.TRUE.equals(existing.getIsMountPoint())
                && targetPubId.equals(existing.getTargetPublicationId())
                && targetRootId.equals(existing.getTargetRootPersonId());
        if (unchangedExistingMount) {
            return;
        }
        targetAccessVerifier.accept(targetPubId);
        if (!personRepository.existsByPublicationIdAndId(targetPubId, targetRootId)) {
            throw new BadRequestException("挂载目标人物不存在");
        }
    }

    private Integer parseOptionalYear(Integer value, String fieldName) {
        if (value != null && (value < -9999 || value > 99999)) {
            throw new BadRequestException(fieldName + " 数值超出有效范围");
        }
        return value;
    }

    private String normalizeOptionalCalendar(String value, String fieldName) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String normalized = value.trim().toLowerCase(java.util.Locale.ROOT);
        if (!("solar".equals(normalized) || "lunar".equals(normalized) || "unknown".equals(normalized))) {
            throw new BadRequestException(fieldName + " 必须是 solar、lunar 或 unknown");
        }
        return normalized;
    }
}
