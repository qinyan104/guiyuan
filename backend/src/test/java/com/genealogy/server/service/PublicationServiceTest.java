package com.genealogy.server.service;

import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.dto.UpdatePersonRequest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.AuditLog;
import com.genealogy.server.model.Family;
import com.genealogy.server.repository.AuditLogRepository;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.PublicationShareLinkRepository;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.service.PublicationAuthorizationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PublicationServiceTest {

    @Mock
    private PublicationRepository publicationRepository;

    @Mock
    private PersonRepository personRepository;

    @Mock
    private FamilyRepository familyRepository;

    @Mock
    private FamilyMemberRepository familyMemberRepository;

    @Mock
    private PhotoRepository photoRepository;

    @Mock
    private PublicationAccessRepository publicationAccessRepository;

    @Mock
    private PublicationShareLinkRepository shareLinkRepository;

    @Mock
    private AuditLogRepository auditLogRepository;

    @Mock
    private PublicationAuthorizationService authorizationService;

    @Mock
    private PublicationTreeLoader treeLoader;

    @Mock
    private PhotoService photoService;

    private PublicationService publicationService;

    private PersonDiffService personDiffService;
    private BranchMergeService branchMergeService;
    private PublicationQueryService queryService;
    private PublicationPersonWriter personWriter;

    @BeforeEach
    void setUp() {
        personDiffService = new PersonDiffService(new ObjectMapper());
        branchMergeService = new BranchMergeService(
                personRepository, familyRepository, familyMemberRepository,
                photoService, authorizationService
        );
        // 只读路径已拆到 PublicationQueryService；读取类用例通过委托间接走到这里，
        // 因此用同一组 mock 构造真实实例，保持原有 stub 生效。
        queryService = new PublicationQueryService(
                publicationRepository, publicationAccessRepository,
                auditLogRepository, new ObjectMapper(), treeLoader
        );
        // 人员/家庭持久化已拆到 PublicationPersonWriter；
        // 相关用例通过委托间接走到这里，因此用同一组 mock 构造真实实例。
        personWriter = new PublicationPersonWriter(
                personRepository, familyRepository, familyMemberRepository, photoService
        );

        publicationService = new PublicationService(
                publicationRepository,
                personRepository,
                familyRepository,
                familyMemberRepository,
                photoRepository,
                publicationAccessRepository,
                shareLinkRepository,
                photoService,
                personDiffService,
                branchMergeService,
                queryService,
                personWriter,
                org.mockito.Mockito.mock(PublicationCleanupService.class)
        );
    }

    @Test
    void createPublicationClonesReferencedPhotoWhenImportUsesApiPhotoUrl() {
        AtomicLong publicationIds = new AtomicLong(100L);
        AtomicLong personIds = new AtomicLong(200L);
        AtomicLong familyIds = new AtomicLong(400L);

        when(publicationRepository.save(any(Publication.class))).thenAnswer(invocation -> {
            Publication publication = invocation.getArgument(0);
            if (publication.getId() == null) {
                publication.setId(publicationIds.getAndIncrement());
            }
            return publication;
        });

        when(personRepository.save(any(Person.class))).thenAnswer(invocation -> {
            Person person = invocation.getArgument(0);
            if (person.getId() == null) {
                person.setId(personIds.getAndIncrement());
            }
            return person;
        });

        when(familyRepository.save(any(Family.class))).thenAnswer(invocation -> {
            Family family = invocation.getArgument(0);
            if (family.getId() == null) {
                family.setId(familyIds.getAndIncrement());
            }
            return family;
        });

        when(photoService.handlePersonAvatar(anyLong(), eq("/api/photos/7"), eq(true))).thenReturn(300L);

        Map<String, Object> publicationData = buildPublicationData("/api/photos/7");

        Long publicationId = publicationService.createPublication(1L, "李氏族谱", "测试导入", PayloadJson.convert(publicationData, PublicationData.class), null, null);

        assertThat(publicationId).isEqualTo(100L);

        ArgumentCaptor<Person> personCaptor = ArgumentCaptor.forClass(Person.class);
        verify(personRepository, atLeast(2)).save(personCaptor.capture());
        Person savedPerson = personCaptor.getAllValues().get(personCaptor.getAllValues().size() - 1);
        assertThat(savedPerson.getId()).isEqualTo(200L);
        assertThat(savedPerson.getPhotoId()).isEqualTo(300L);
    }

    @Test
    void updatePublicationKeepsExistingPhotoReferenceWithoutCreatingAnotherPhotoRow() {
        AtomicLong recreatedFamilyIds = new AtomicLong(401L);

        Publication publication = new Publication();
        publication.setId(100L);
        when(publicationRepository.findById(100L)).thenReturn(Optional.of(publication));
        when(publicationRepository.save(any(Publication.class))).thenAnswer(invocation -> invocation.getArgument(0));

        Person existingPerson = new Person();
        existingPerson.setId(200L);
        existingPerson.setPublicationId(100L);
        existingPerson.setPersonId("p1");
        existingPerson.setPhotoId(7L);
        when(personRepository.findByPublicationId(100L)).thenReturn(List.of(existingPerson));

        when(familyRepository.save(any(Family.class))).thenAnswer(invocation -> {
            Family family = invocation.getArgument(0);
            if (family.getId() == null) {
                family.setId(recreatedFamilyIds.getAndIncrement());
            }
            return family;
        });

        publicationService.updatePublication(100L, 0L, "李氏族谱", "更新", PayloadJson.convert(buildPublicationData("/api/photos/7"), PublicationData.class), null, null);

        verify(photoService, never()).handlePersonAvatar(anyLong(), any(), anyBoolean());
        assertThat(existingPerson.getPhotoId()).isEqualTo(7L);
    }

    @Test
    void listPublicationsIncludesLastUpdatedByFromLatestPublicationAuditLog() {
        Publication publication = new Publication();
        publication.setId(7L);
        publication.setUserId(1L);
        publication.setTitle("陈氏宗谱");
        publication.setSubtitle("协作卷");
        publication.setUpdatedAt(java.time.LocalDateTime.of(2026, 5, 10, 12, 0));

        AuditLog latestLog = new AuditLog();
        latestLog.setUsername("alice");
        latestLog.setAction("UPDATE_PUB");
        latestLog.setTargetType("publication");
        latestLog.setTargetId(7L);

        when(publicationAccessRepository.findByUserId(1L)).thenReturn(List.of());
        when(publicationRepository.findByUserIdOrderByUpdatedAtDesc(1L)).thenReturn(List.of(publication));
        when(publicationRepository.findAccessibleByUserId(1L)).thenReturn(List.of(publication));
        when(auditLogRepository.findLatestByTargetIds(
                eq("publication"),
                any(),
                any()
        ))
                .thenReturn(List.of(latestLog));

        List<Map<String, Object>> result = publicationService.listPublications(1L).stream()
                .map(PayloadJson::legacyMap).toList();

        assertThat(result).hasSize(1);
        assertThat(result.get(0))
                .containsEntry("lastUpdatedBy", "alice")
                .containsEntry("lastActivityAction", "UPDATE_PUB");
    }

    @Test
    void createPublicationImportsLegacyUploadUrlIntoPhotoTable() throws Exception {
        AtomicLong publicationIds = new AtomicLong(100L);
        AtomicLong personIds = new AtomicLong(200L);
        AtomicLong familyIds = new AtomicLong(400L);

        when(publicationRepository.save(any(Publication.class))).thenAnswer(invocation -> {
            Publication publication = invocation.getArgument(0);
            if (publication.getId() == null) {
                publication.setId(publicationIds.getAndIncrement());
            }
            return publication;
        });

        when(personRepository.save(any(Person.class))).thenAnswer(invocation -> {
            Person person = invocation.getArgument(0);
            if (person.getId() == null) {
                person.setId(personIds.getAndIncrement());
            }
            return person;
        });

        when(familyRepository.save(any(Family.class))).thenAnswer(invocation -> {
            Family family = invocation.getArgument(0);
            if (family.getId() == null) {
                family.setId(familyIds.getAndIncrement());
            }
            return family;
        });

        when(photoService.handlePersonAvatar(anyLong(), any(), anyBoolean())).thenReturn(300L);

        Files.createDirectories(Path.of("uploads"));
        String fileName = "legacy-import-" + UUID.randomUUID() + ".png";
        Path uploadFile = Path.of("uploads", fileName);
        byte[] imageBytes = new byte[]{9, 8, 7, 6};
        Files.write(uploadFile, imageBytes);

        try {
            publicationService.createPublication(1L, "李氏族谱", "旧数据导入",
                    PayloadJson.convert(buildPublicationData("/uploads/" + fileName), PublicationData.class), null, null);

            ArgumentCaptor<Person> personCaptor = ArgumentCaptor.forClass(Person.class);
            verify(personRepository, atLeast(2)).save(personCaptor.capture());
            Person savedPerson = personCaptor.getAllValues().get(personCaptor.getAllValues().size() - 1);
            assertThat(savedPerson.getId()).isEqualTo(200L);
            assertThat(savedPerson.getPhotoId()).isEqualTo(300L);
        } finally {
            Files.deleteIfExists(uploadFile);
        }
    }

    @Test
    void updatePublicationPersistsBranchMountFieldsFromPublicationSnapshot() {
        AtomicLong recreatedPersonIds = new AtomicLong(201L);
        AtomicLong recreatedFamilyIds = new AtomicLong(401L);

        Publication publication = new Publication();
        publication.setId(100L);
        when(publicationRepository.findById(100L)).thenReturn(Optional.of(publication));
        when(publicationRepository.save(any(Publication.class))).thenAnswer(invocation -> invocation.getArgument(0));

        when(personRepository.findByPublicationId(100L)).thenReturn(List.of());
        when(familyRepository.findByPublicationId(100L)).thenReturn(List.of());

        when(personRepository.save(any(Person.class))).thenAnswer(invocation -> {
            Person person = invocation.getArgument(0);
            if (person.getId() == null) {
                person.setId(recreatedPersonIds.getAndIncrement());
            }
            return person;
        });

        when(familyRepository.save(any(Family.class))).thenAnswer(invocation -> {
            Family family = invocation.getArgument(0);
            if (family.getId() == null) {
                family.setId(recreatedFamilyIds.getAndIncrement());
            }
            return family;
        });

        publicationService.updatePublication(
                100L,
                0L,
                "Main Publication",
                "Updated",
                PayloadJson.convert(buildPublicationData("/api/photos/7", true, 9L, 42L), PublicationData.class),
                null,
                null
        );

        ArgumentCaptor<Person> personCaptor = ArgumentCaptor.forClass(Person.class);
        verify(personRepository, atLeast(2)).save(personCaptor.capture());
        Person savedPerson = personCaptor.getAllValues().get(personCaptor.getAllValues().size() - 1);
        assertThat(savedPerson.getIsMountPoint()).isTrue();
        assertThat(savedPerson.getTargetPublicationId()).isEqualTo(9L);
        assertThat(savedPerson.getTargetRootPersonId()).isEqualTo(42L);
    }

    @Test
    @SuppressWarnings("unchecked")
    void loadPublicationIncludesBranchMountMetadata() {
        Publication master = new Publication();
        master.setId(100L);
        master.setTitle("Main Publication");
        master.setSubtitle("Main Subtitle");
        master.setFocusFamilyId("f1");

        when(publicationRepository.findById(100L)).thenReturn(Optional.of(master));
        
        // Mock the federated data loader
        doAnswer(invocation -> {
            assertThat(invocation.getArgument(6, Boolean.class)).isFalse();
            Map<String, com.genealogy.server.types.Person> people = invocation.getArgument(3);
            Map<String, Object> personJson = new LinkedHashMap<>();
            personJson.put("id", "p1");
            personJson.put("name", "Mounted Person");
            personJson.put("isMountPoint", true);
            Map<String, Object> mountTarget = new LinkedHashMap<>();
            mountTarget.put("publicationId", 9L);
            mountTarget.put("publicationTitle", "Branch Publication");
            mountTarget.put("rootPersonId", 42L);
            personJson.put("mountPointTarget", mountTarget);
            people.put("p1", PayloadJson.convert(personJson, com.genealogy.server.types.Person.class));
            return null;
        }).when(treeLoader).loadFederatedData(any(), any(Integer.class), any(String.class), any(Map.class), any(Map.class), any(), eq(false));

        Map<String, Object> response = PayloadJson.legacyMap(publicationService.loadPublication(100L));

        Map<String, Object> publicationJson = (Map<String, Object>) response.get("publication");
        Map<String, Object> people = (Map<String, Object>) publicationJson.get("people");
        Map<String, Object> personJson = (Map<String, Object>) people.get("p1");

        assertThat(personJson).containsEntry("isMountPoint", true);
        assertThat(personJson).containsKey("mountPointTarget");

        Map<String, Object> mountTarget = (Map<String, Object>) personJson.get("mountPointTarget");
        assertThat(mountTarget).containsEntry("publicationId", 9L);
        assertThat(mountTarget).containsEntry("publicationTitle", "Branch Publication");
        assertThat(mountTarget).containsEntry("rootPersonId", 42L);
    }

    @Test
    void updatePublicationRejectsStaleRevision() {
        Publication publication = new Publication();
        publication.setId(7L);
        publication.setTitle("Current");
        publication.setRevision(5L);

        when(publicationRepository.findById(7L)).thenReturn(Optional.of(publication));

        assertThatThrownBy(() -> publicationService.updatePublication(
                7L,
                4L,
                "Updated",
                "",
                PayloadJson.convert(Map.of("focusFamilyId", "", "people", Map.of(), "families", Map.of()), PublicationData.class),
                "{}",
                "{}"))
            .isInstanceOf(ConflictException.class)
            .hasMessageContaining("数据已过期");
    }

    @Test
    void updatePersonRejectsStaleRevision() {
        Publication publication = new Publication();
        publication.setId(7L);
        publication.setRevision(10L);

        when(publicationRepository.findById(7L)).thenReturn(Optional.of(publication));

        assertThatThrownBy(() -> publicationService.updatePerson(
                7L,
                9L,
                "p1",
                PayloadJson.convert(Map.of("name", "New Name"), UpdatePersonRequest.class)))
            .isInstanceOf(ConflictException.class)
            .hasMessageContaining("数据已过期");
    }

    @Test
    void loadPublicationPreservesStoredJsonNullInfoAndOmitsAbsentInfo() {
        Publication publication = new Publication();
        publication.setId(100L);
        publication.setPublicationInfoJson(" \nnull\t");
        when(publicationRepository.findById(100L)).thenReturn(Optional.of(publication));
        ObjectMapper mapper = new ObjectMapper();
        com.fasterxml.jackson.databind.JsonNode storedNull = mapper.valueToTree(publicationService.loadPublication(100L));
        assertThat(storedNull.at("/publication").has("info")).isTrue();
        assertThat(storedNull.at("/publication/info").isNull()).isTrue();

        publication.setPublicationInfoJson(null);
        com.fasterxml.jackson.databind.JsonNode absent = mapper.valueToTree(publicationService.loadPublication(100L));
        assertThat(absent.at("/publication").has("info")).isFalse();
    }

    private Map<String, Object> buildPublicationData(String avatarUrl) {
        return buildPublicationData(avatarUrl, false, null, null);
    }

    private Map<String, Object> buildPublicationData(
            String avatarUrl,
            boolean isMountPoint,
            Long targetPublicationId,
            Long rootPersonId
    ) {
        Map<String, Object> person = new LinkedHashMap<>();
        person.put("id", "p1");
        person.put("name", "李明");
        person.put("gender", "male");
        person.put("avatarUrl", avatarUrl);
        if (isMountPoint) {
            person.put("isMountPoint", true);
            Map<String, Object> mountPointTarget = new LinkedHashMap<>();
            mountPointTarget.put("publicationId", targetPublicationId);
            mountPointTarget.put("rootPersonId", rootPersonId);
            person.put("mountPointTarget", mountPointTarget);
        }

        Map<String, Object> people = new LinkedHashMap<>();
        people.put("p1", person);

        Map<String, Object> family = new LinkedHashMap<>();
        family.put("id", "f1");
        family.put("adults", List.of("p1"));
        family.put("children", List.of());

        Map<String, Object> families = new LinkedHashMap<>();
        families.put("f1", family);

        Map<String, Object> publicationData = new LinkedHashMap<>();
        publicationData.put("focusFamilyId", "f1");
        publicationData.put("people", people);
        publicationData.put("families", families);
        return publicationData;
    }
}
