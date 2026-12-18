package com.genealogy.server.service;

import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.model.BranchSyncRequest;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.BranchSyncRequestRepository;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BranchStewardshipServiceTest {

    @Mock private PublicationRepository publicationRepository;
    @Mock private PersonRepository personRepository;
    @Mock private FamilyRepository familyRepository;
    @Mock private FamilyMemberRepository familyMemberRepository;
    @Mock private PublicationAccessRepository accessRepository;
    @Mock private BranchSyncRequestRepository syncRequestRepository;
    @Mock private BranchMergeService branchMergeService;
    @Mock private PublicationTreeLoader treeLoader;
    @Mock private PhotoService photoService;
    @Mock private PublicationAuthorizationService authorizationService;
    @Mock private UserRepository userRepository;
    @Mock private PlatformTransactionManager transactionManager;

    private BranchStewardshipService service;

    @BeforeEach
    void setUp() {
        service = new BranchStewardshipService(
                publicationRepository,
                personRepository,
                familyRepository,
                familyMemberRepository,
                accessRepository,
                syncRequestRepository,
                branchMergeService,
                treeLoader,
                photoService,
                authorizationService,
                userRepository,
                transactionManager
        );
    }

    @Test
    void splitBranchClonesSubtreeGrantsStewardEditorAndMarksMountPoint() {
        Publication master = new Publication();
        master.setId(1L);
        master.setTitle("张氏总谱");

        Person root = new Person();
        root.setId(10L);
        root.setPublicationId(1L);
        root.setPersonId("p2");
        root.setName("二房始祖");
        root.setIsMountPoint(false);

        Family fam = new Family();
        fam.setId(100L);
        fam.setPublicationId(1L);
        fam.setFamilyId("f2");

        FamilyMember fm = new FamilyMember();
        fm.setFamilyDbId(100L);
        fm.setPersonDbId(10L);
        fm.setRole("adult");
        fm.setSortOrder(0);

        User steward = new User();
        steward.setId(9L);

        when(publicationRepository.findById(1L)).thenReturn(Optional.of(master));
        when(personRepository.findByPublicationIdAndPersonId(1L, "p2")).thenReturn(Optional.of(root));
        when(branchMergeService.collectSubtreeIds(1L, 10L))
                .thenReturn(new BranchMergeService.SubtreeResult(Set.of(10L), Set.of(100L)));
        when(personRepository.findAllById(Set.of(10L))).thenReturn(List.of(root));
        when(familyRepository.findAllById(Set.of(100L))).thenReturn(List.of(fam));
        when(familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(List.of(100L))).thenReturn(List.of(fm));
        when(userRepository.findById(9L)).thenReturn(Optional.of(steward));

        when(publicationRepository.save(any(Publication.class))).thenAnswer(inv -> {
            Publication p = inv.getArgument(0);
            if (p.getId() == null) p.setId(20L);
            return p;
        });
        when(personRepository.save(any(Person.class))).thenAnswer(inv -> {
            Person p = inv.getArgument(0);
            if (p.getId() == null) p.setId(200L);
            return p;
        });
        when(familyRepository.save(any(Family.class))).thenAnswer(inv -> {
            Family f = inv.getArgument(0);
            if (f.getId() == null) f.setId(300L);
            return f;
        });

        UserSubject operator = new UserSubject(1L, "admin", "ADMIN");
        Map<String, Object> result = service.splitBranch(1L, "p2", "二房支谱", 9L, operator);

        assertThat(result).containsEntry("branchPublicationId", 20L);
        assertThat(result).containsEntry("mountPersonId", "p2");
        ArgumentCaptor<Publication> publicationCaptor = ArgumentCaptor.forClass(Publication.class);
        verify(publicationRepository, atLeastOnce()).save(publicationCaptor.capture());
        assertThat(publicationCaptor.getAllValues())
                .filteredOn(publication -> Long.valueOf(20L).equals(publication.getId()))
                .allSatisfy(publication -> assertThat(publication.getUserId()).isEqualTo(1L));
        assertThat(root.getIsMountPoint()).isTrue();
        assertThat(root.getTargetPublicationId()).isEqualTo(20L);
        assertThat(root.getTargetRootPersonId()).isEqualTo(200L);

        ArgumentCaptor<PublicationAccess> accessCaptor = ArgumentCaptor.forClass(PublicationAccess.class);
        verify(accessRepository, atLeastOnce()).save(accessCaptor.capture());
        assertThat(accessCaptor.getAllValues())
                .anySatisfy(a -> {
                    assertThat(a.getUserId()).isEqualTo(9L);
                    assertThat(a.getRole()).isEqualTo("EDITOR");
                });
    }

    @Test
    void acceptingAlreadyAcceptedRequestIsIdempotentWithoutRewritingData() {
        BranchSyncRequest req = new BranchSyncRequest();
        req.setId(5L);
        req.setMasterPublicationId(1L);
        req.setMountPersonId("p2");
        req.setBranchPublicationId(20L);
        req.setSubmittedByUserId(9L);
        req.setTargetRevision(12L);
        req.setAcceptedRevision(12L);
        req.setReviewedByUserId(1L);
        req.setStatus("ACCEPTED");

        when(syncRequestRepository.findById(5L)).thenReturn(Optional.of(req));

        Map<String, Object> res = service.acceptSyncRequest(1L, 5L, new UserSubject(1L, "admin", "ADMIN"));

        assertThat(res).containsEntry("status", "ACCEPTED");
        assertThat(res).containsEntry("acceptedRevision", 12L);
        verify(publicationRepository, org.mockito.Mockito.never()).save(any(Publication.class));
        verify(personRepository, org.mockito.Mockito.never()).save(any(Person.class));
    }

    @Test
    void splitBranchRejectsAlreadyMountedPerson() {
        Publication master = new Publication();
        master.setId(1L);
        Person root = new Person();
        root.setId(10L);
        root.setIsMountPoint(true);

        when(publicationRepository.findById(1L)).thenReturn(Optional.of(master));
        when(personRepository.findByPublicationIdAndPersonId(1L, "p2")).thenReturn(Optional.of(root));

        assertThatThrownBy(() -> service.splitBranch(1L, "p2", "支谱", null, new UserSubject(1L, "admin", "ADMIN")))
                .isInstanceOf(ConflictException.class);
    }
}
