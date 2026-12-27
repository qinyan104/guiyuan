package com.genealogy.server.integration;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.BranchSyncRequestRepository;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.service.BranchStewardshipService;
import com.genealogy.server.service.PublicationAuthorizationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;

@SpringBootTest
@ActiveProfiles("test")
class BranchMergeBaseIntegrationTest {

    @Autowired private BranchStewardshipService service;
    @Autowired private PublicationRepository publicationRepository;
    @Autowired private PersonRepository personRepository;
    @Autowired private FamilyRepository familyRepository;
    @Autowired private FamilyMemberRepository familyMemberRepository;
    @Autowired private BranchSyncRequestRepository requestRepository;
    @MockBean private PublicationAuthorizationService authorizationService;

    private final UserSubject owner = new UserSubject(7001L, "owner", "USER");

    @Test
    void acceptKeepsMasterSideEditWhenBranchEditedAnotherFieldAfterSplit() {
        doAnswer(inv -> null).when(authorizationService).require(any(), anyLong(), any(AccessPermission.class));
        Publication master = publicationRepository.saveAndFlush(publication(1L, "总谱"));
        Person root = person(master.getId(), "root", "根人物");
        root.setNote("分房时的备注");
        root.setBirth("1900");
        root = personRepository.saveAndFlush(root);

        Map<String, Object> split = service.splitBranch(master.getId(), "root", "长房支谱", null, owner);
        long branchId = ((Number) split.get("branchPublicationId")).longValue();

        Person masterRoot = personRepository.findByPublicationIdAndPersonId(master.getId(), "root").orElseThrow();
        masterRoot.setNote("总谱后来补充的备注");
        masterRoot = personRepository.saveAndFlush(masterRoot);
        Person branchRoot = personRepository.findByPublicationIdAndPersonId(branchId, "root").orElseThrow();
        branchRoot.setBirth("1901");
        personRepository.saveAndFlush(branchRoot);

        Map<String, Object> submitted = service.submitSyncRequest(branchId, master.getId(), null, "支谱校订生年", owner);
        Map<String, Object> accepted = service.acceptSyncRequest(master.getId(), ((Number) submitted.get("id")).longValue(), owner);
        assertThat(accepted).containsEntry("status", "ACCEPTED");

        Person merged = personRepository.findById(masterRoot.getId()).orElseThrow();
        assertThat(merged.getBirth()).isEqualTo("1901");
        assertThat(merged.getNote()).isEqualTo("总谱后来补充的备注");
    }

    @Test
    void acceptRejectsWhenBothSidesChangedSameFieldDifferently() {
        doAnswer(inv -> null).when(authorizationService).require(any(), anyLong(), any(AccessPermission.class));
        Publication master = publicationRepository.saveAndFlush(publication(1L, "总谱"));
        Person root = person(master.getId(), "root", "根人物");
        root.setNote("分房时的备注");
        root = personRepository.saveAndFlush(root);

        Map<String, Object> split = service.splitBranch(master.getId(), "root", "长房支谱", null, owner);
        long branchId = ((Number) split.get("branchPublicationId")).longValue();

        Person masterRoot = personRepository.findByPublicationIdAndPersonId(master.getId(), "root").orElseThrow();
        masterRoot.setNote("总谱写的备注");
        masterRoot = personRepository.saveAndFlush(masterRoot);
        Person branchRoot = personRepository.findByPublicationIdAndPersonId(branchId, "root").orElseThrow();
        branchRoot.setNote("支谱写的备注");
        personRepository.saveAndFlush(branchRoot);

        Map<String, Object> submitted = service.submitSyncRequest(branchId, master.getId(), null, "支谱改备注", owner);
        long requestId = ((Number) submitted.get("id")).longValue();

        assertThatThrownBy(() -> service.acceptSyncRequest(master.getId(), requestId, owner))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("备注");
        assertThat(requestRepository.findById(requestId).orElseThrow().getStatus()).isEqualTo("PENDING");
        assertThat(personRepository.findById(masterRoot.getId()).orElseThrow().getNote()).isEqualTo("总谱写的备注");
    }

    @Test
    void acceptRejectsWhenMasterAndBranchChangeSameFamilyRelationship() {
        doAnswer(inv -> null).when(authorizationService).require(any(), anyLong(), any(AccessPermission.class));
        Publication master = publicationRepository.saveAndFlush(publication(1L, "总谱"));
        Person root = personRepository.saveAndFlush(person(master.getId(), "root", "根人物"));
        Person child = personRepository.saveAndFlush(person(master.getId(), "child", "子女"));
        Family family = new Family();
        family.setPublicationId(master.getId());
        family.setFamilyId("root-family");
        family = familyRepository.saveAndFlush(family);
        FamilyMember adult = member(family.getId(), root.getId(), "adult", null, 0);
        FamilyMember childMember = member(family.getId(), child.getId(), "child", "birth", 1);
        familyMemberRepository.saveAllAndFlush(java.util.List.of(adult, childMember));

        Map<String, Object> split = service.splitBranch(master.getId(), "root", "长房支谱", null, owner);
        long branchId = ((Number) split.get("branchPublicationId")).longValue();
        Family masterFamily = familyRepository.findByPublicationIdAndFamilyId(master.getId(), "root-family").orElseThrow();
        Family branchFamily = familyRepository.findByPublicationIdAndFamilyId(branchId, "root-family").orElseThrow();
        FamilyMember masterChild = familyMemberRepository.findByFamilyDbIdOrderBySortOrder(masterFamily.getId()).stream()
                .filter(item -> "child".equals(item.getRole())).findFirst().orElseThrow();
        FamilyMember branchChild = familyMemberRepository.findByFamilyDbIdOrderBySortOrder(branchFamily.getId()).stream()
                .filter(item -> "child".equals(item.getRole())).findFirst().orElseThrow();
        masterChild.setRelationType("adopted");
        familyMemberRepository.saveAndFlush(masterChild);
        branchChild.setRelationType("step");
        familyMemberRepository.saveAndFlush(branchChild);

        Map<String, Object> submitted = service.submitSyncRequest(branchId, master.getId(), null, "调整亲子关系", owner);
        long requestId = ((Number) submitted.get("id")).longValue();
        assertThatThrownBy(() -> service.acceptSyncRequest(master.getId(), requestId, owner))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("成员关系");
        assertThat(requestRepository.findById(requestId).orElseThrow().getStatus()).isEqualTo("PENDING");
        assertThat(familyMemberRepository.findByFamilyDbIdOrderBySortOrder(masterFamily.getId()))
                .extracting(FamilyMember::getRelationType).containsExactly(null, "adopted");
    }

    @Test
    void acceptRejectsWhenBranchHasNoMergeBaseline() {
        doAnswer(inv -> null).when(authorizationService).require(any(), anyLong(), any(AccessPermission.class));
        Publication master = publicationRepository.saveAndFlush(publication(1L, "总谱"));
        Person mount = personRepository.saveAndFlush(person(master.getId(), "mount", "根人物"));
        mount.setNote("总谱后续修改");
        mount = personRepository.saveAndFlush(mount);

        Publication branch = publicationRepository.saveAndFlush(publication(7001L, "旧支谱"));
        Person branchRoot = personRepository.saveAndFlush(person(branch.getId(), "root", "根人物"));
        branchRoot.setNote("支谱旧值");
        personRepository.saveAndFlush(branchRoot);

        mount.setIsMountPoint(true);
        mount.setTargetPublicationId(branch.getId());
        mount.setTargetRootPersonId(branchRoot.getId());
        personRepository.saveAndFlush(mount);

        Map<String, Object> submitted = service.submitSyncRequest(branch.getId(), master.getId(), "mount", "旧支谱提交", owner);
        long requestId = ((Number) submitted.get("id")).longValue();

        assertThatThrownBy(() -> service.acceptSyncRequest(master.getId(), requestId, owner))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("基线");
        assertThat(personRepository.findById(mount.getId()).orElseThrow().getNote()).isEqualTo("总谱后续修改");
    }

    @Test
    void forceOverwriteAllowsLegacyBranchWithoutBaselineAfterExplicitConfirmation() {
        doAnswer(inv -> null).when(authorizationService).require(any(), anyLong(), any(AccessPermission.class));
        Publication master = publicationRepository.saveAndFlush(publication(1L, "总谱"));
        Person mount = personRepository.saveAndFlush(person(master.getId(), "mount", "根人物"));
        mount.setNote("总谱后续修改");
        mount = personRepository.saveAndFlush(mount);

        Publication branch = publicationRepository.saveAndFlush(publication(7001L, "旧支谱"));
        Person branchRoot = personRepository.saveAndFlush(person(branch.getId(), "root", "根人物"));
        branchRoot.setNote("支谱旧值");
        personRepository.saveAndFlush(branchRoot);

        mount.setIsMountPoint(true);
        mount.setTargetPublicationId(branch.getId());
        mount.setTargetRootPersonId(branchRoot.getId());
        personRepository.saveAndFlush(mount);

        Map<String, Object> submitted = service.submitSyncRequest(branch.getId(), master.getId(), "mount", "人工核对后强制覆盖", owner);
        long requestId = ((Number) submitted.get("id")).longValue();

        Map<String, Object> accepted = service.acceptSyncRequest(master.getId(), requestId, owner, true);
        assertThat(accepted).containsEntry("status", "ACCEPTED");
        assertThat(personRepository.findById(mount.getId()).orElseThrow().getNote()).isEqualTo("支谱旧值");
    }

    private Publication publication(long userId, String title) {
        Publication publication = new Publication();
        publication.setUserId(userId);
        publication.setTitle(title);
        return publication;
    }

    private FamilyMember member(long familyId, long personId, String role, String relationType, int sortOrder) {
        FamilyMember member = new FamilyMember();
        member.setFamilyDbId(familyId);
        member.setPersonDbId(personId);
        member.setRole(role);
        member.setRelationType(relationType);
        member.setSortOrder(sortOrder);
        return member;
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
}
