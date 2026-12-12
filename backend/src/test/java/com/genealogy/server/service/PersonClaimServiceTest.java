package com.genealogy.server.service;

import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.PersonClaimInvite;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.PersonClaimInviteRepository;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PersonClaimServiceTest {

    @Mock private PersonClaimRepository claimRepository;
    @Mock private PersonClaimInviteRepository inviteRepository;
    @Mock private PersonRepository personRepository;
    @Mock private FamilyMemberRepository familyMemberRepository;
    @Mock private PublicationAccessRepository accessRepository;
    @Mock private UserRepository userRepository;

    private PersonClaimService service;

    @BeforeEach
    void setUp() {
        service = new PersonClaimService(
                claimRepository,
                inviteRepository,
                personRepository,
                familyMemberRepository,
                accessRepository,
                userRepository
        );
    }

    @Test
    void redeemInviteCreatesActiveClaimAndGrantsViewerAccess() {
        Person person = new Person();
        person.setId(10L);
        person.setPublicationId(1L);
        person.setName("张三");

        PersonClaimInvite invite = new PersonClaimInvite();
        invite.setId(5L);
        invite.setPublicationId(1L);
        invite.setPersonDbId(10L);
        invite.setCode("ABCD2345");
        invite.setCreatedBy(99L);
        invite.setExpiresAt(LocalDateTime.now().plusDays(3));

        when(inviteRepository.findByCode("ABCD2345")).thenReturn(Optional.of(invite));
        when(inviteRepository.markUsedIfUnused(eq(5L), eq(7L), any(LocalDateTime.class))).thenReturn(1);
        when(personRepository.findById(10L)).thenReturn(Optional.of(person));
        when(claimRepository.findByPublicationIdAndPersonDbIdAndStatus(1L, 10L, "ACTIVE")).thenReturn(Optional.empty());
        when(claimRepository.save(any(PersonClaim.class))).thenAnswer(inv -> {
            PersonClaim c = inv.getArgument(0);
            c.setId(100L);
            return c;
        });
        when(accessRepository.findByPublicationIdAndUserId(1L, 7L)).thenReturn(Optional.empty());

        Map<String, Object> result = service.redeemInvite("abcd2345", 7L);

        assertThat(result).containsEntry("status", "ACTIVE");
        assertThat(result).containsEntry("personName", "张三");

        ArgumentCaptor<PublicationAccess> accessCaptor = ArgumentCaptor.forClass(PublicationAccess.class);
        verify(accessRepository).save(accessCaptor.capture());
        assertThat(accessCaptor.getValue().getRole()).isEqualTo("VIEWER");
        assertThat(accessCaptor.getValue().getPublicationId()).isEqualTo(1L);
    }

    @Test
    void revokeClaimRemovesOnlyCurrentPublicationViewerAccess() {
        PersonClaim claim = new PersonClaim();
        claim.setId(12L);
        claim.setPublicationId(1L);
        claim.setPersonDbId(10L);
        claim.setUserId(7L);
        claim.setStatus("ACTIVE");

        PublicationAccess viewerAccess = new PublicationAccess();
        viewerAccess.setPublicationId(1L);
        viewerAccess.setUserId(7L);
        viewerAccess.setRole("VIEWER");

        when(claimRepository.findById(12L)).thenReturn(Optional.of(claim));
        when(accessRepository.findByPublicationIdAndUserId(1L, 7L)).thenReturn(Optional.of(viewerAccess));

        service.revokeClaim(1L, 12L, 99L);

        assertThat(claim.getStatus()).isEqualTo("REVOKED");
        verify(accessRepository).delete(viewerAccess);
        verify(accessRepository, never()).deleteByUserId(any());
    }

    @Test
    void getAllowedReviewPersonIdsIncludesDirectFamilyButExcludesIndependentlyClaimedPeers() {
        PersonClaim selfClaim = new PersonClaim();
        selfClaim.setPublicationId(1L);
        selfClaim.setPersonDbId(10L);
        selfClaim.setUserId(7L);
        selfClaim.setStatus("ACTIVE");

        PersonClaim brotherClaim = new PersonClaim();
        brotherClaim.setPublicationId(1L);
        brotherClaim.setPersonDbId(12L);
        brotherClaim.setUserId(8L);
        brotherClaim.setStatus("ACTIVE");

        FamilyMember selfInParentFamily = new FamilyMember();
        selfInParentFamily.setFamilyDbId(50L);
        selfInParentFamily.setPersonDbId(10L);

        FamilyMember father = new FamilyMember();
        father.setFamilyDbId(50L);
        father.setPersonDbId(11L);

        FamilyMember brother = new FamilyMember();
        brother.setFamilyDbId(50L);
        brother.setPersonDbId(12L);

        when(claimRepository.findAllByPublicationIdAndUserIdAndStatus(1L, 7L, "ACTIVE"))
                .thenReturn(List.of(selfClaim));
        when(familyMemberRepository.findByPersonDbIdIn(Set.of(10L))).thenReturn(List.of(selfInParentFamily));
        when(familyMemberRepository.findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(Set.of(50L)))
                .thenReturn(List.of(father, selfInParentFamily, brother));
        when(claimRepository.findByPublicationIdAndStatus(1L, "ACTIVE"))
                .thenReturn(List.of(selfClaim, brotherClaim));

        Set<Long> allowed = service.getAllowedReviewPersonIds(1L, 7L);

        assertThat(allowed).containsExactlyInAnyOrder(10L, 11L);
        assertThat(allowed).doesNotContain(12L);
    }

    @Test
    void approveClaimRejectsWhenPersonAlreadyClaimedByAnotherUser() {
        PersonClaim pending = new PersonClaim();
        pending.setId(20L);
        pending.setPublicationId(1L);
        pending.setPersonDbId(10L);
        pending.setUserId(8L);
        pending.setStatus("PENDING");

        PersonClaim active = new PersonClaim();
        active.setId(19L);
        active.setPublicationId(1L);
        active.setPersonDbId(10L);
        active.setUserId(7L);
        active.setStatus("ACTIVE");

        when(claimRepository.findById(20L)).thenReturn(Optional.of(pending));
        when(claimRepository.findByPublicationIdAndPersonDbIdAndStatus(1L, 10L, "ACTIVE"))
                .thenReturn(Optional.of(active));

        assertThatThrownBy(() -> service.approveClaim(1L, 20L, 99L))
                .isInstanceOf(ConflictException.class);
    }
}
