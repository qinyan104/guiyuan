package com.genealogy.server.service;

import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PublicationTreeLoaderTest {

    @Mock
    private PersonRepository personRepository;
    @Mock
    private FamilyRepository familyRepository;
    @Mock
    private FamilyMemberRepository familyMemberRepository;
    @Mock

    private PublicationRepository publicationRepository;

    @Mock
    private BranchMergeService branchMergeService;
    @Mock
    private PublicationAuthorizationService authorizationService;

    private final UserSubject subject = new UserSubject(1L, "USER", "tester");
    private PublicationTreeLoader treeLoader;



    @BeforeEach

    void setUp() {

        treeLoader = new PublicationTreeLoader(personRepository, familyRepository, familyMemberRepository, publicationRepository, branchMergeService, authorizationService, null);

    }

    @Test
    void loadFederatedDataResolvesMountPointsRecursively() {
        // Parent pub has 1 person (mount point)
        Person mountPoint = new Person();
        mountPoint.setId(1L);
        mountPoint.setPersonId("P001");
        mountPoint.setName("Mount Point");
        mountPoint.setPublicationId(10L);
        mountPoint.setIsMountPoint(true);
        mountPoint.setTargetPublicationId(20L);
        
        // Target pub has 1 person
        Person targetPerson = new Person();
        targetPerson.setId(2L);
        targetPerson.setPersonId("P002");
        targetPerson.setPublicationId(20L);
        targetPerson.setName("Target Branch Node");
        
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(mountPoint));
        when(personRepository.findByPublicationId(20L)).thenReturn(List.of(targetPerson));
        when(familyRepository.findByPublicationId(10L)).thenReturn(List.of());
        when(familyRepository.findByPublicationId(20L)).thenReturn(List.of());
        
        Map<String, com.genealogy.server.types.Person> people = new HashMap<>();
        Map<String, com.genealogy.server.types.FamilyUnit> families = new HashMap<>();
        
        when(authorizationService.can(subject, 20L, AccessPermission.READ_FULL)).thenReturn(true);
        treeLoader.loadFederatedData(10L, 1, "", people, families, subject);
        
        assertThat(people).hasSize(2);
        assertThat(people.containsKey("P001")).isTrue();
        assertThat(people.containsKey("branch_20_P002")).isTrue();
        assertThat(people.get("branch_20_P002").name()).isEqualTo("Target Branch Node");
    }

    @Test
    void loadWithoutSubjectDoesNotExpandMountTargets() {
        Person mountPoint = new Person();
        mountPoint.setPersonId("P001");
        mountPoint.setPublicationId(10L);
        mountPoint.setIsMountPoint(true);
        mountPoint.setTargetPublicationId(20L);
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(mountPoint));
        when(familyRepository.findByPublicationId(10L)).thenReturn(List.of());

        Map<String, com.genealogy.server.types.Person> people = new HashMap<>();
        treeLoader.loadFederatedData(10L, 1, "", people, new HashMap<>());

        assertThat(people).containsOnlyKeys("P001");
        verify(personRepository, times(0)).findByPublicationId(20L);
    }

    @Test
    void loadWithSubjectDoesNotExpandMountWhenTargetReadIsDenied() {
        Person mountPoint = new Person();
        mountPoint.setPersonId("P001");
        mountPoint.setPublicationId(10L);
        mountPoint.setIsMountPoint(true);
        mountPoint.setTargetPublicationId(20L);
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(mountPoint));
        when(familyRepository.findByPublicationId(10L)).thenReturn(List.of());
        when(authorizationService.can(subject, 20L, AccessPermission.READ_FULL)).thenReturn(false);
        when(authorizationService.can(subject, 20L, AccessPermission.READ_REDACTED)).thenReturn(false);

        Map<String, com.genealogy.server.types.Person> people = new HashMap<>();
        treeLoader.loadFederatedData(10L, 1, "", people, new HashMap<>(), subject);

        assertThat(people).containsOnlyKeys("P001");
        verify(personRepository, times(0)).findByPublicationId(20L);
    }

    @Test
    void personAndFamilyPayloadsKeepTheirDocumentedKeyContract() {
        Person person = new Person();
        person.setId(1L);
        person.setPersonId("P001");
        person.setPublicationId(10L);
        person.setName("张三");
        person.setGender("male");
        person.setBirth("1900-01-01");
        person.setDeath("1980-01-01");
        person.setDeceased(true);
        person.setAge("80");
        person.setTitleName("族长");
        person.setClan("太原");
        person.setNote("备注");
        person.setHighlightRole("focus");
        person.setPhotoId(42L);

        Family family = new Family();
        family.setId(5L);
        family.setPublicationId(10L);
        family.setFamilyId("F001");
        family.setBranchMode("uxorilocal");

        FamilyMember member = new FamilyMember();
        member.setFamilyDbId(5L);
        member.setPersonDbId(1L);
        member.setRole("adult");
        member.setSortOrder(0);

        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(person));
        when(familyRepository.findByPublicationId(10L)).thenReturn(List.of(family));
        when(familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(List.of(5L)))
                .thenReturn(List.of(member));

        Map<String, com.genealogy.server.types.Person> people = new HashMap<>();
        Map<String, com.genealogy.server.types.FamilyUnit> families = new HashMap<>();
        treeLoader.loadFederatedData(10L, 0, "", people, families);

        // 这些键名就是前端与导出所依赖的线上契约；改名或漏写会让前端静默拿到 undefined。
        // rowVersion 是单人原子保存用的行级并发令牌，由服务端分配，前端只读。
        assertThat(PayloadJson.legacyMap(people.get("P001"))).containsOnlyKeys(
                "id", "dbId", "name", "gender", "birth", "death", "deceased",
                "age", "titleName", "clan", "note", "highlightRole", "avatarUrl", "rowVersion");
        assertThat(PayloadJson.legacyMap(people.get("P001"))).containsEntry("avatarUrl", "/api/photos/42");

        assertThat(PayloadJson.legacyMap(families.get("F001"))).containsOnlyKeys("id", "adults", "children", "branchMode");
        assertThat(PayloadJson.legacyMap(families.get("F001"))).containsEntry("adults", List.of("P001"));
        assertThat(PayloadJson.legacyMap(families.get("F001"))).containsEntry("children", List.of());
    }

    @Test
    void loadFederatedDataReusesSharedTargetPublication() {
        Person firstMountPoint = new Person();
        firstMountPoint.setId(1L);
        firstMountPoint.setPersonId("P001");
        firstMountPoint.setName("First Mount");
        firstMountPoint.setPublicationId(10L);
        firstMountPoint.setIsMountPoint(true);
        firstMountPoint.setTargetPublicationId(20L);

        Person secondMountPoint = new Person();
        secondMountPoint.setId(2L);
        secondMountPoint.setPersonId("P002");
        secondMountPoint.setName("Second Mount");
        secondMountPoint.setPublicationId(10L);
        secondMountPoint.setIsMountPoint(true);
        secondMountPoint.setTargetPublicationId(20L);

        Person targetPerson = new Person();
        targetPerson.setId(3L);
        targetPerson.setPersonId("P003");
        targetPerson.setPublicationId(20L);
        targetPerson.setName("Target Branch Node");

        Publication targetPublication = new Publication();
        targetPublication.setId(20L);
        targetPublication.setTitle("目标分支");

        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(firstMountPoint, secondMountPoint));
        when(personRepository.findByPublicationId(20L)).thenReturn(List.of(targetPerson));
        when(familyRepository.findByPublicationId(10L)).thenReturn(List.of());
        when(familyRepository.findByPublicationId(20L)).thenReturn(List.of());
        when(publicationRepository.findById(20L)).thenReturn(Optional.of(targetPublication));

        Map<String, com.genealogy.server.types.Person> people = new HashMap<>();
        Map<String, com.genealogy.server.types.FamilyUnit> families = new HashMap<>();

        when(authorizationService.can(subject, 20L, AccessPermission.READ_FULL)).thenReturn(true);
        treeLoader.loadFederatedData(10L, 1, "", people, families, subject);

        assertThat(people).containsKeys("P001", "P002", "branch_20_P003");
        verify(publicationRepository, times(1)).findById(20L);
        verify(personRepository, times(1)).findByPublicationId(20L);
        verify(familyRepository, times(1)).findByPublicationId(20L);
    }
}
