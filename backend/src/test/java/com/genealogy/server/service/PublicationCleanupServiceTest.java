package com.genealogy.server.service;

import com.genealogy.server.model.FamilyPhoto;
import com.genealogy.server.repository.BranchSyncRequestRepository;
import com.genealogy.server.repository.FamilyPhotoRepository;
import com.genealogy.server.repository.FamilyPhotoTagRepository;
import com.genealogy.server.repository.PersonClaimInviteRepository;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.storage.BinaryStorage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.util.List;

import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PublicationCleanupServiceTest {

    private FamilyPhotoRepository familyPhotoRepository;
    private FamilyPhotoTagRepository familyPhotoTagRepository;
    private PersonClaimRepository personClaimRepository;
    private PersonClaimInviteRepository personClaimInviteRepository;
    private BranchSyncRequestRepository branchSyncRequestRepository;
    private BinaryStorage binaryStorage;
    private PublicationCleanupService cleanupService;

    @BeforeEach
    void setUp() {
        familyPhotoRepository = mock(FamilyPhotoRepository.class);
        familyPhotoTagRepository = mock(FamilyPhotoTagRepository.class);
        personClaimRepository = mock(PersonClaimRepository.class);
        personClaimInviteRepository = mock(PersonClaimInviteRepository.class);
        branchSyncRequestRepository = mock(BranchSyncRequestRepository.class);
        binaryStorage = mock(BinaryStorage.class);
        cleanupService = new PublicationCleanupService(
                familyPhotoRepository,
                familyPhotoTagRepository,
                personClaimRepository,
                personClaimInviteRepository,
                branchSyncRequestRepository,
                binaryStorage
        );
    }

    @Test
    void cleansGalleryPhotosTagsDiskBinariesAndAuxiliaryRecords() throws IOException {
        FamilyPhoto p1 = new FamilyPhoto();
        p1.setId(11L);
        p1.setPublicationId(50L);
        p1.setStorageKey("gallery/50/a.jpg");

        FamilyPhoto p2 = new FamilyPhoto();
        p2.setId(12L);
        p2.setPublicationId(50L);
        p2.setStorageKey("gallery/50/b.png");

        when(familyPhotoRepository.findByPublicationIdOrderByTakenYearDescCreatedAtDesc(50L))
                .thenReturn(List.of(p1, p2));

        cleanupService.cleanupAuxiliaryRecords(50L);

        verify(familyPhotoTagRepository).deleteByPhotoIdIn(List.of(11L, 12L));
        verify(familyPhotoRepository).deleteAll(List.of(p1, p2));
        verify(binaryStorage).delete("gallery/50/a.jpg");
        verify(binaryStorage).delete("gallery/50/b.png");
        verify(personClaimInviteRepository).deleteByPublicationId(50L);
        verify(personClaimRepository).deleteByPublicationId(50L);
        verify(branchSyncRequestRepository).deleteByMasterPublicationIdOrBranchPublicationId(50L, 50L);
    }

    @Test
    void skipsGalleryDeletionsWhenNoGalleryPhotosExist() throws IOException {
        when(familyPhotoRepository.findByPublicationIdOrderByTakenYearDescCreatedAtDesc(60L))
                .thenReturn(List.of());

        cleanupService.cleanupAuxiliaryRecords(60L);

        verify(familyPhotoTagRepository, never()).deleteByPhotoIdIn(anyList());
        verify(binaryStorage, never()).delete(org.mockito.ArgumentMatchers.anyString());
        verify(personClaimInviteRepository).deleteByPublicationId(60L);
        verify(personClaimRepository).deleteByPublicationId(60L);
        verify(branchSyncRequestRepository).deleteByMasterPublicationIdOrBranchPublicationId(60L, 60L);
    }
}
