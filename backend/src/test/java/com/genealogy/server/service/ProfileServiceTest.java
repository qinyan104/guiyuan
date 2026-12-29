package com.genealogy.server.service;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ForbiddenException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.ChangeRequest;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.ChangeRequestRepository;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ProfileServiceTest {

    private PersonClaimRepository personClaimRepository;
    private PersonRepository personRepository;
    private PublicationRepository publicationRepository;
    private ChangeRequestRepository changeRequestRepository;
    private PersonClaimService personClaimService;
    private PublicationAuthorizationService authorizationService;
    private ProfileService profileService;

    @BeforeEach
    void setUp() {
        personClaimRepository = mock(PersonClaimRepository.class);
        personRepository = mock(PersonRepository.class);
        publicationRepository = mock(PublicationRepository.class);
        changeRequestRepository = mock(ChangeRequestRepository.class);
        personClaimService = mock(PersonClaimService.class);
        authorizationService = mock(PublicationAuthorizationService.class);
        profileService = new ProfileService(
                personClaimRepository, personRepository, publicationRepository,
                changeRequestRepository, personClaimService, authorizationService
        );
    }

    private PersonClaim activeClaim(Long userId, Long pubId, Long personDbId) {
        PersonClaim claim = new PersonClaim();
        claim.setUserId(userId);
        claim.setPublicationId(pubId);
        claim.setPersonDbId(personDbId);
        claim.setStatus("ACTIVE");
        return claim;
    }

    private Person samplePerson(Long dbId, Long pubId) {
        Person p = new Person();
        p.setId(dbId);
        p.setPublicationId(pubId);
        p.setPersonId("p1");
        p.setName("张建国");
        p.setGender("male");
        p.setBirth("1965-03-10");
        p.setDeceased(false);
        p.setNote("老家安徽");
        p.setPhotoId(88L);
        return p;
    }

    @Test
    void getMyProfileReturnsPersonPublicationAvatarAndPendingFlag() {
        Publication pub = new Publication();
        pub.setId(10L);
        pub.setTitle("张氏家谱");

        when(personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(5L, "ACTIVE"))
                .thenReturn(Optional.of(activeClaim(5L, 10L, 100L)));
        when(personRepository.findById(100L)).thenReturn(Optional.of(samplePerson(100L, 10L)));
        when(publicationRepository.findById(10L)).thenReturn(Optional.of(pub));
        when(changeRequestRepository.existsByPersonDbIdAndStatus(100L, "pending")).thenReturn(true);

        Map<String, Object> profile = profileService.getMyProfile(5L);

        assertThat(profile.get("hasPendingChanges")).isEqualTo(true);
        assertThat(profile.get("personDbId")).isEqualTo(100L);
        @SuppressWarnings("unchecked")
        Map<String, Object> person = (Map<String, Object>) profile.get("person");
        assertThat(person).containsEntry("name", "张建国")
                .containsEntry("avatarUrl", "/api/photos/88")
                .containsEntry("deceased", false);
        @SuppressWarnings("unchecked")
        Map<String, Object> pubMap = (Map<String, Object>) profile.get("publication");
        assertThat(pubMap).containsEntry("id", 10L).containsEntry("title", "张氏家谱");
    }

    @Test
    void getMyProfileThrowsNotFoundWhenUnclaimedOrMissingPerson() {
        when(personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(5L, "ACTIVE"))
                .thenReturn(Optional.empty());
        assertThatThrownBy(() -> profileService.getMyProfile(5L)).isInstanceOf(NotFoundException.class);

        when(personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(5L, "ACTIVE"))
                .thenReturn(Optional.of(activeClaim(5L, 10L, 100L)));
        when(personRepository.findById(100L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> profileService.getMyProfile(5L)).isInstanceOf(NotFoundException.class);
    }

    @Test
    void updateMyNameSubmitsChangeRequestInsteadOfDirectMutation() {
        Person person = samplePerson(100L, 10L);
        when(personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(5L, "ACTIVE"))
                .thenReturn(Optional.of(activeClaim(5L, 10L, 100L)));
        when(personClaimService.getAllowedReviewPersonIds(10L, 5L)).thenReturn(Set.of(100L));
        when(personRepository.findById(100L)).thenReturn(Optional.of(person));
        when(changeRequestRepository.existsByPersonDbIdAndStatus(100L, "pending")).thenReturn(false);

        profileService.updateMyName(5L, "  张国强  ");

        ArgumentCaptor<ChangeRequest> captor = ArgumentCaptor.forClass(ChangeRequest.class);
        verify(changeRequestRepository).save(captor.capture());
        assertThat(captor.getValue().getFieldName()).isEqualTo("name");
        assertThat(captor.getValue().getNewValue()).isEqualTo("张国强");
        verify(personRepository, never()).save(person);
        verify(publicationRepository, never()).bumpRevision(10L);
    }

    @Test
    void updateMyNameRejectsBlankName() {
        assertThatThrownBy(() -> profileService.updateMyName(5L, "   "))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> profileService.updateMyName(5L, null))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void submitProfileChangePersistsOnlyChangedAllowedFieldsAndRejectsUnknownFields() {
        Person person = samplePerson(100L, 10L);
        when(personClaimService.getAllowedReviewPersonIds(10L, 5L)).thenReturn(Set.of(100L));
        when(personRepository.findById(100L)).thenReturn(Optional.of(person));
        when(changeRequestRepository.existsByPersonDbIdAndStatus(100L, "pending")).thenReturn(false);

        Map<String, Object> changes = new LinkedHashMap<>();
        changes.put("name", "张建国"); // unchanged
        changes.put("note", "迁居上海"); // changed
        changes.put("deceased", true); // changed

        profileService.submitProfileChange(5L, 10L, 100L, changes);

        ArgumentCaptor<ChangeRequest> captor = ArgumentCaptor.forClass(ChangeRequest.class);
        verify(changeRequestRepository, times(2)).save(captor.capture());
        assertThat(captor.getAllValues())
                .extracting(ChangeRequest::getFieldName, ChangeRequest::getOldValue, ChangeRequest::getNewValue)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("note", "老家安徽", "迁居上海"),
                        org.assertj.core.groups.Tuple.tuple("deceased", "false", "true")
                );

        // Unknown field must be rejected immediately
        assertThatThrownBy(() -> profileService.submitProfileChange(5L, 10L, 100L, Map.of("unknownField", "x")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("unknownField");
    }

    @Test
    void submitProfileChangeBlocksUnauthorizedTargetOrExistingPendingRequest() {
        when(personClaimService.getAllowedReviewPersonIds(10L, 5L)).thenReturn(Set.of(200L));
        assertThatThrownBy(() -> profileService.submitProfileChange(5L, 10L, 100L, Map.of("name", "王芳")))
                .isInstanceOf(ForbiddenException.class);

        when(personClaimService.getAllowedReviewPersonIds(10L, 5L)).thenReturn(Set.of(100L));
        when(personRepository.findById(100L)).thenReturn(Optional.of(samplePerson(100L, 10L)));
        when(changeRequestRepository.existsByPersonDbIdAndStatus(100L, "pending")).thenReturn(true);
        assertThatThrownBy(() -> profileService.submitProfileChange(5L, 10L, 100L, Map.of("name", "王芳")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("待审核");
        verify(changeRequestRepository, never()).save(any());
    }
}
