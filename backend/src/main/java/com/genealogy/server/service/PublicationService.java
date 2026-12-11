package com.genealogy.server.service;

import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.auth.AccessSubject;
import com.genealogy.server.dto.PublicationPatchRequest;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.exception.NotFoundException;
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

    public record SaveResult(Long newRevision, String personDiff) {}

    public PublicationService(PublicationRepository publicationRepository, PersonRepository personRepository,
                              FamilyRepository familyRepository, FamilyMemberRepository familyMemberRepository,
                              PhotoRepository photoRepository,
                              PublicationAccessRepository publicationAccessRepository,
                              PublicationShareLinkRepository shareLinkRepository,
                              PhotoService photoService,
                              PersonDiffService personDiffService,
                              BranchMergeService branchMergeService,
                              PublicationQueryService queryService,
                              PublicationPersonWriter personWriter) {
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
    public List<Map<String, Object>> listPublications(Long userId) {
        return queryService.listPublications(userId);
    }

    /**
     * @see PublicationQueryService#loadPublication(Long)
     */
    public Map<String, Object> loadPublication(Long publicationId) {
        return queryService.loadPublication(publicationId);
    }

    public Map<String, Object> loadPublication(Long publicationId, AccessSubject subject) {
        return queryService.loadPublication(publicationId, subject);
    }

    public Map<String, Object> loadPublication(Long publicationId, AccessSubject subject, boolean expandMounts) {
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
                                  Map<String, Object> publicationData, String settingsJson,
                                  String infoJson) {
        Map<String, Object> localPublicationData = localPublicationData(publicationData);
        Publication publication = new Publication();
        publication.setUserId(userId);
        publication.setTitle(title != null ? title : "Untitled publication");
        publication.setSubtitle(subtitle != null ? subtitle : "");
        publication.setSettingsJson(settingsJson);
        publication.setPublicationInfoJson(infoJson);
        String focusFamilyId = (String) localPublicationData.get("focusFamilyId");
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
                                  Map<String, Object> publicationData, String settingsJson,
                                  String infoJson) {
        Map<String, Object> localPublicationData = localPublicationData(publicationData);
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
        String focusFamilyId = (String) localPublicationData.get("focusFamilyId");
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

        @SuppressWarnings("unchecked")
        Map<String, Object> people = (Map<String, Object>) localPublicationData.get("people");
        String diff = personDiffService.computePersonDiff(people, dbPersonCache);

        personWriter.savePersonsAndFamilies(
                publicationId,
                localPublicationData,
                existingPersons,
                familyRepository.findByPublicationId(publicationId),
                false
        );
        publicationRepository.flush();

        return new SaveResult(publication.getRevision(), diff);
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

        Map<String, Object> merged = PublicationPatchMerger.merge(
                existingPersons, existingFamilies, membersByFamilyDbId, patch);
        personWriter.validatePublicationData(merged);

        Map<String, Person> dbPersonCache = new HashMap<>();
        for (Person person : existingPersons) {
            dbPersonCache.put(person.getPersonId(), person);
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> mergedPeople = (Map<String, Object>) merged.get("people");
        String diff = personDiffService.computePersonDiff(mergedPeople, dbPersonCache);

        personWriter.applyPatch(
                publicationId,
                patch.getPeople(),
                patch.getFamilies(),
                patch.getDeletedPersonIds(),
                patch.getDeletedFamilyIds(),
                existingPersons,
                existingFamilies,
                false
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

        return new SaveResult(publication.getRevision(), diff);
    }

    @Transactional
    public void deletePublication(Long publicationId) {
        if (personRepository.existsByIsMountPointTrueAndTargetPublicationId(publicationId)) {
            throw new ConflictException("该支谱正被总谱挂载引用，请先解绑后再删除");
        }
        shareLinkRepository.deleteByPublicationId(publicationId);
        publicationAccessRepository.deleteByPublicationId(publicationId);
        familyMemberRepository.deleteByPublicationId(publicationId);
        familyRepository.deleteByPublicationId(publicationId);
        photoRepository.deleteByPublicationId(publicationId);
        personRepository.deleteByPublicationId(publicationId);
        publicationRepository.deleteById(publicationId);
    }

    @Transactional
    public SaveResult updatePerson(Long publicationId, Long expectedRevision, String personId, Map<String, Object> data) {
        Publication publication = publicationRepository.findById(publicationId)
                .orElseThrow(() -> new NotFoundException("Publication not found"));

        verifyRevision(publication, expectedRevision);

        if (isFederatedId(personId)) {
            throw new BadRequestException("挂载分支人物为只读，请进入来源族谱编辑。");
        }

        Person person = personRepository.findByPublicationIdAndPersonId(publicationId, personId)
                .orElseThrow(() -> new NotFoundException("Person not found"));

        String diff = personDiffService.computeSinglePersonDiff(person, data, personId);

        if (data.containsKey("name")) {
            person.setName(requireOptionalString(data, "name"));
        }
        if (data.containsKey("gender")) {
            person.setGender(requireOptionalString(data, "gender"));
        }
        if (data.containsKey("birth")) {
            person.setBirth(requireOptionalString(data, "birth"));
        }
        if (data.containsKey("death")) {
            person.setDeath(requireOptionalString(data, "death"));
        }
        if (data.containsKey("birthYear")) {
            person.setBirthYear(parseOptionalYear(data.get("birthYear"), "birthYear"));
        }
        if (data.containsKey("deathYear")) {
            person.setDeathYear(parseOptionalYear(data.get("deathYear"), "deathYear"));
        }
        if (data.containsKey("birthCalendar")) {
            person.setBirthCalendar(normalizeOptionalCalendar(requireOptionalString(data, "birthCalendar"), "birthCalendar"));
        }
        if (data.containsKey("deathCalendar")) {
            person.setDeathCalendar(normalizeOptionalCalendar(requireOptionalString(data, "deathCalendar"), "deathCalendar"));
        }
        if (data.containsKey("deceased")) {
            person.setDeceased(requireOptionalBoolean(data, "deceased"));
        }
        // 如果 death 有值，自动推断为已故（避免前端未传 deceased 导致数据不一致）
        if (person.getDeath() != null && !person.getDeath().isBlank()) {
            person.setDeceased(true);
        }
        Map<String, Object> validationMap = new HashMap<>();
        validationMap.put("name", person.getName());
        validationMap.put("birth", person.getBirth());
        validationMap.put("death", person.getDeath());
        validationMap.put("deceased", person.getDeceased());
        DataValidationService.validatePersonDates(validationMap);
        DataValidationService.validatePersonLifeStatus(validationMap);
        if (data.containsKey("age")) {
            person.setAge(requireOptionalString(data, "age"));
        }
        if (data.containsKey("titleName")) {
            person.setTitleName(requireOptionalString(data, "titleName"));
        }
        if (data.containsKey("clan")) {
            person.setClan(requireOptionalString(data, "clan"));
        }
        if (data.containsKey("note")) {
            person.setNote(requireOptionalString(data, "note"));
        }
        if (data.containsKey("highlightRole")) {
            person.setHighlightRole(requireOptionalString(data, "highlightRole"));
        }
        personWriter.applyMountPointMetadata(person, data);

        if (data.containsKey("avatarUrl")) {
            String avatarUrl = requireOptionalString(data, "avatarUrl");
            if (avatarUrl == null || avatarUrl.isEmpty()) {
                person.setPhotoId(null);
            } else {
                Long photoId = photoService.handlePersonAvatar(person.getId(), avatarUrl, false);
                if (photoId != null) {
                    person.setPhotoId(photoId);
                }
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

        markPublicationUpdated(publication);
        publication = publicationRepository.save(publication);
        publicationRepository.flush();
        return new SaveResult(publication.getRevision(), diff);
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

    @SuppressWarnings("unchecked")
    private Map<String, Object> localPublicationData(Map<String, Object> data) {
        Map<String, Object> localData = new LinkedHashMap<>(data);
        localData.put("people", filterFederatedEntries((Map<String, Object>) data.get("people")));
        localData.put("families", filterFederatedEntries((Map<String, Object>) data.get("families")));
        return localData;
    }

    private Map<String, Object> filterFederatedEntries(Map<String, Object> entries) {
        if (entries == null) {
            return null;
        }
        Map<String, Object> localEntries = new LinkedHashMap<>();
        entries.forEach((id, value) -> {
            if (!isFederatedId(id)) {
                localEntries.put(id, value);
            }
        });
        return localEntries;
    }

    static boolean isFederatedId(String id) {
        return id != null && id.startsWith(FEDERATED_ID_PREFIX);
    }

    public BranchMergeService.SubtreeResult collectSubtreeIds(Long rootPersonDbId) {
        return branchMergeService.collectSubtreeIds(rootPersonDbId);
    }

    private Integer parseOptionalYear(Object value, String fieldName) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number n) {
            double d = n.doubleValue();
            if (!Double.isFinite(d) || d < -9999 || d > 99999) {
                throw new BadRequestException(fieldName + " 数值超出有效范围");
            }
            return n.intValue();
        }
        if (value instanceof String s) {
            if (s.isBlank()) {
                return null;
            }
            try {
                return Integer.parseInt(s.trim());
            } catch (NumberFormatException e) {
                throw new BadRequestException(fieldName + " 必须是有效整数");
            }
        }
        throw new BadRequestException(fieldName + " 必须是有效整数");
    }

    private String requireOptionalString(Map<String, Object> data, String fieldName) {
        Object value = data.get(fieldName);
        if (value == null) {
            return null;
        }
        if (value instanceof String s) {
            return s;
        }
        throw new BadRequestException(fieldName + " 必须是字符串");
    }

    private Boolean requireOptionalBoolean(Map<String, Object> data, String fieldName) {
        Object value = data.get(fieldName);
        if (value == null) {
            return null;
        }
        if (value instanceof Boolean b) {
            return b;
        }
        throw new BadRequestException(fieldName + " 必须是布尔值");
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
