package com.genealogy.server.integration;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.model.BranchSyncRequest;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.BranchSyncRequestRepository;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.service.PhotoService;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.service.BranchStewardshipService;
import com.genealogy.server.service.PublicationAuthorizationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;

@SpringBootTest
@ActiveProfiles("test")
class BranchStewardshipSyncIntegrationTest {

    @Autowired private BranchStewardshipService service;
    @Autowired private PublicationRepository publicationRepository;
    @Autowired private PersonRepository personRepository;
    @Autowired private FamilyRepository familyRepository;
    @Autowired private FamilyMemberRepository familyMemberRepository;
    @Autowired private PhotoRepository photoRepository;
    @Autowired private PhotoService photoService;
    @Autowired private BranchSyncRequestRepository requestRepository;
    @MockBean private PublicationAuthorizationService authorizationService;

    private final UserSubject owner = new UserSubject(7001L, "owner", "USER");

    @Test
    void acceptWritesRootPhotoPeopleFamiliesAndPreventsRepeatedCopying() {
        doAnswer(inv -> null).when(authorizationService).require(any(), anyLong(), any(AccessPermission.class));
        Publication master = publicationRepository.saveAndFlush(publication(1L, "总谱"));
        Person mount = personRepository.saveAndFlush(person(master.getId(), "mount", "根人物"));
        mount.setBirth("总谱原有生年");
        mount.setNote("总谱原有备注");
        mount = personRepository.saveAndFlush(mount);
        Person masterOther = personRepository.saveAndFlush(person(master.getId(), "other", "总谱其他人物"));
        Family unrelatedFamily = familyRepository.saveAndFlush(family(master.getId(), "master-family"));

        Publication branch = publicationRepository.saveAndFlush(publication(7001L, "支谱"));
        Person root = personRepository.saveAndFlush(person(branch.getId(), "root", "根人物（支谱校订）"));
        root.setBirth("1900");
        root.setNote("支谱新注");
        root.setPrimaryParentFamilyId("branch-family");
        Photo sourcePhoto = new Photo();
        sourcePhoto.setPersonDbId(root.getId());
        sourcePhoto.setMimeType("image/png");
        sourcePhoto.setData(new byte[]{1, 2, 3});
        root.setPhotoId(photoRepository.saveAndFlush(sourcePhoto).getId());
        root = personRepository.saveAndFlush(root);
        Person child = personRepository.saveAndFlush(person(branch.getId(), "child", "支谱子女"));
        Family sourceFamily = familyRepository.saveAndFlush(family(branch.getId(), "branch-family"));
        familyMemberRepository.saveAndFlush(member(sourceFamily.getId(), root.getId(), "adult"));
        familyMemberRepository.saveAndFlush(member(sourceFamily.getId(), child.getId(), "child"));
        mount.setIsMountPoint(true);
        mount.setTargetPublicationId(branch.getId());
        mount.setTargetRootPersonId(root.getId());
        mount = personRepository.saveAndFlush(mount);
        branch.setBranchBaseJson("""
                {"root":{"name":"根人物","gender":"unknown","birth":"总谱原有生年","death":null,
                "birthYear":null,"deathYear":null,"birthCalendar":null,"deathCalendar":null,
                "deceased":"false","age":null,"titleName":null,"clan":null,
                "note":"总谱原有备注","highlightRole":null}}
                """);
        branch = publicationRepository.saveAndFlush(branch);

        Map<String, Object> submitted = service.submitSyncRequest(branch.getId(), master.getId(), "mount", "校订根资料并新增子女", owner);
        long requestId = ((Number) submitted.get("id")).longValue();
        long masterRevision = publicationRepository.findById(master.getId()).orElseThrow().getRevision();

        Map<String, Object> accepted = service.acceptSyncRequest(master.getId(), requestId, owner);
        assertThat(accepted).containsEntry("status", "ACCEPTED");
        assertThat(accepted).containsEntry("acceptedRevision", branch.getRevision());
        assertThat(publicationRepository.findById(master.getId()).orElseThrow().getRevision()).isEqualTo(masterRevision + 1);

        Person syncedRoot = personRepository.findById(mount.getId()).orElseThrow();
        assertThat(syncedRoot.getName()).isEqualTo("根人物（支谱校订）");
        assertThat(syncedRoot.getBirth()).isEqualTo("1900");
        assertThat(syncedRoot.getNote()).isEqualTo("支谱新注");
        assertThat(syncedRoot.getIsMountPoint()).isTrue();
        assertThat(syncedRoot.getTargetPublicationId()).isEqualTo(branch.getId());
        assertThat(syncedRoot.getPhotoId()).isNotNull().isNotEqualTo(sourcePhoto.getId());
        Photo clonedPhoto = photoRepository.findById(syncedRoot.getPhotoId()).orElseThrow();
        assertThat(photoService.readPhotoData(clonedPhoto)).containsExactly(1, 2, 3);
        assertThat(clonedPhoto.getData()).isNull();
        assertThat(clonedPhoto.getStorageKey()).isNotBlank();
        assertThat(clonedPhoto.getPersonDbId()).isEqualTo(mount.getId());

        Person syncedChild = personRepository.findByPublicationId(master.getId()).stream()
                .filter(p -> p.getName().equals("支谱子女")).findFirst().orElseThrow();
        assertThat(syncedChild.getPersonId()).isEqualTo("child");
        assertThat(personRepository.findByPublicationId(master.getId())).hasSize(3);
        Family syncedFamily = familyRepository.findByPublicationIdAndFamilyId(master.getId(), "branch-family").orElseThrow();
        List<FamilyMember> syncedMembers = familyMemberRepository.findByFamilyDbIdOrderBySortOrder(syncedFamily.getId());
        assertThat(syncedMembers).hasSize(2);
        assertThat(syncedMembers).extracting(FamilyMember::getPersonDbId)
                .containsExactly(mount.getId(), syncedChild.getId());
        assertThat(personRepository.findById(masterOther.getId())).isPresent();
        assertThat(familyRepository.findById(unrelatedFamily.getId())).isPresent();

        service.acceptSyncRequest(master.getId(), requestId, owner);
        assertThat(personRepository.findByPublicationId(master.getId())).hasSize(3);
        assertThat(familyRepository.findByPublicationId(master.getId())).hasSize(2);
        assertThat(publicationRepository.findById(master.getId()).orElseThrow().getRevision()).isEqualTo(masterRevision + 1);
        BranchSyncRequest stored = requestRepository.findById(requestId).orElseThrow();
        assertThat(stored.getReviewedByUserId()).isEqualTo(7001L);
    }

    @Test
    void acceptRejectsStaleBranchRevisionWithoutWritingAnything() {
        doAnswer(inv -> null).when(authorizationService).require(any(), anyLong(), any(AccessPermission.class));
        Publication master = publicationRepository.saveAndFlush(publication(1L, "总谱"));
        Person mount = personRepository.saveAndFlush(person(master.getId(), "mount", "根人物"));
        Publication branch = publicationRepository.saveAndFlush(publication(7001L, "支谱"));
        Person root = personRepository.saveAndFlush(person(branch.getId(), "root", "根人物"));
        mount.setIsMountPoint(true);
        mount.setTargetPublicationId(branch.getId());
        mount.setTargetRootPersonId(root.getId());
        mount = personRepository.saveAndFlush(mount);
        Map<String, Object> submitted = service.submitSyncRequest(branch.getId(), master.getId(), "mount", null, owner);
        branch.setTitle("申请后继续编辑");
        publicationRepository.saveAndFlush(branch);

        assertThatThrownBy(() -> service.acceptSyncRequest(master.getId(), ((Number) submitted.get("id")).longValue(), owner))
                .isInstanceOf(ConflictException.class);
        assertThat(requestRepository.findById(((Number) submitted.get("id")).longValue()).orElseThrow().getStatus())
                .isEqualTo("PENDING");
        assertThat(personRepository.findByPublicationId(master.getId())).hasSize(1);
    }

    private Publication publication(long userId, String title) {
        Publication publication = new Publication();
        publication.setUserId(userId);
        publication.setTitle(title);
        return publication;
    }

    private Person person(long publicationId, String id, String name) {
        Person person = new Person();
        person.setPublicationId(publicationId);
        person.setPersonId(id);
        person.setName(name);
        person.setGender("unknown");
        person.setIsMountPoint(false);
        return person;
    }

    private Family family(long publicationId, String id) {
        Family family = new Family();
        family.setPublicationId(publicationId);
        family.setFamilyId(id);
        return family;
    }

    private FamilyMember member(long familyId, long personId, String role) {
        FamilyMember member = new FamilyMember();
        member.setFamilyDbId(familyId);
        member.setPersonDbId(personId);
        member.setRole(role);
        member.setSortOrder("adult".equals(role) ? 0 : 1);
        return member;
    }
}
