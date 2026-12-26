package com.genealogy.server.service;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ForbiddenException;
import com.genealogy.server.model.Person;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.PublicationShareLinkRepository;
import com.genealogy.server.types.MountPointTarget;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class MountPointAuthorizationTest {

    private PersonRepository personRepository;
    private PublicationService publicationService;

    @BeforeEach
    void setUp() {
        personRepository = mock(PersonRepository.class);
        publicationService = new PublicationService(
                mock(PublicationRepository.class),
                personRepository,
                mock(FamilyRepository.class),
                mock(FamilyMemberRepository.class),
                mock(PhotoRepository.class),
                mock(PublicationAccessRepository.class),
                mock(PublicationShareLinkRepository.class),
                mock(PhotoService.class),
                mock(PersonDiffService.class),
                mock(BranchMergeService.class),
                mock(PublicationQueryService.class),
                mock(PublicationPersonWriter.class),
                mock(PublicationCleanupService.class)
        );
    }

    @Test
    void blocksCrossTenantUnauthorizedMountPoint() {
        var malicious = com.genealogy.server.types.Person.builder()
                .id("p1").name("张大明").isMountPoint(true)
                .mountPointTarget(new MountPointTarget(999L, 1L))
                .build();
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of());

        assertThatThrownBy(() -> publicationService.requireAuthorizedMountTargets(
                10L,
                Map.of("p1", malicious),
                targetPubId -> {
                    if (targetPubId.equals(999L)) {
                        throw new ForbiddenException("无权访问目标族谱");
                    }
                }
        )).isInstanceOf(ForbiddenException.class);
    }

    @Test
    void blocksSelfMountAndNonExistentTargetPerson() {
        var selfMount = com.genealogy.server.types.Person.builder()
                .id("p1").name("张大明").isMountPoint(true)
                .targetPublicationId(10L).targetRootPersonId(1L)
                .build();
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of());

        assertThatThrownBy(() -> publicationService.requireAuthorizedMountTargets(
                10L, Map.of("p1", selfMount), id -> {}
        )).isInstanceOf(BadRequestException.class).hasMessageContaining("自身");

        var missingTarget = com.genealogy.server.types.Person.builder()
                .id("p1").name("张大明").isMountPoint(true)
                .targetPublicationId(20L).targetRootPersonId(888L)
                .build();
        when(personRepository.existsByPublicationIdAndId(20L, 888L)).thenReturn(false);

        assertThatThrownBy(() -> publicationService.requireAuthorizedMountTargets(
                10L, Map.of("p1", missingTarget), id -> {}
        )).isInstanceOf(BadRequestException.class).hasMessageContaining("不存在");
    }

    @Test
    void allowsUnchangedExistingMountPointWithoutRequiringTargetEditPermission() {
        Person existing = new Person();
        existing.setPublicationId(10L);
        existing.setPersonId("p1");
        existing.setIsMountPoint(true);
        existing.setTargetPublicationId(20L);
        existing.setTargetRootPersonId(5L);
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(existing));

        var unchanged = com.genealogy.server.types.Person.builder()
                .id("p1").name("张大明").isMountPoint(true)
                .targetPublicationId(20L).targetRootPersonId(5L)
                .build();

        assertThatCode(() -> publicationService.requireAuthorizedMountTargets(
                10L,
                Map.of("p1", unchanged),
                id -> { throw new ForbiddenException("should not be called for unchanged mount"); }
        )).doesNotThrowAnyException();
    }
}
