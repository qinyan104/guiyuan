package com.genealogy.server.service;

import com.genealogy.server.model.FamilyPhoto;
import com.genealogy.server.model.UploadedFile;
import com.genealogy.server.repository.BranchSyncRequestRepository;
import com.genealogy.server.repository.FamilyPhotoRepository;
import com.genealogy.server.repository.FamilyPhotoTagRepository;
import com.genealogy.server.repository.PersonClaimInviteRepository;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.UploadedFileRepository;
import com.genealogy.server.storage.BinaryStorage;
import com.genealogy.server.storage.StorageTransactions;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 清理族谱删除时无外键级联的附属记录与磁盘文件（V30 家族相册、认领记录、认领邀请、支谱同步请求）。
 */
@Service
public class PublicationCleanupService {

    private final FamilyPhotoRepository familyPhotoRepository;
    private final FamilyPhotoTagRepository familyPhotoTagRepository;
    private final PersonClaimRepository personClaimRepository;
    private final PersonClaimInviteRepository personClaimInviteRepository;
    private final BranchSyncRequestRepository branchSyncRequestRepository;
    private final BinaryStorage binaryStorage;
    private UploadedFileRepository uploadedFileRepository;

    @Autowired(required = false)
    public void setUploadedFileRepository(UploadedFileRepository uploadedFileRepository) {
        this.uploadedFileRepository = uploadedFileRepository;
    }

    public PublicationCleanupService(FamilyPhotoRepository familyPhotoRepository,
                                     FamilyPhotoTagRepository familyPhotoTagRepository,
                                     PersonClaimRepository personClaimRepository,
                                     PersonClaimInviteRepository personClaimInviteRepository,
                                     BranchSyncRequestRepository branchSyncRequestRepository,
                                     BinaryStorage binaryStorage) {
        this.familyPhotoRepository = familyPhotoRepository;
        this.familyPhotoTagRepository = familyPhotoTagRepository;
        this.personClaimRepository = personClaimRepository;
        this.personClaimInviteRepository = personClaimInviteRepository;
        this.branchSyncRequestRepository = branchSyncRequestRepository;
        this.binaryStorage = binaryStorage;
    }

    @Transactional
    public void cleanupAuxiliaryRecords(Long publicationId) {
        List<FamilyPhoto> galleryPhotos =
                familyPhotoRepository.findByPublicationIdOrderByTakenYearDescCreatedAtDesc(publicationId);
        if (!galleryPhotos.isEmpty()) {
            List<Long> photoIds = galleryPhotos.stream().map(FamilyPhoto::getId).toList();
            familyPhotoTagRepository.deleteByPhotoIdIn(photoIds);
            familyPhotoRepository.deleteAll(galleryPhotos);
            for (FamilyPhoto photo : galleryPhotos) {
                if (photo.getStorageKey() != null && !photo.getStorageKey().isBlank()) {
                    StorageTransactions.deleteAfterCommit(binaryStorage, photo.getStorageKey());
                }
            }
        }

        if (uploadedFileRepository != null) {
            List<UploadedFile> uploadedFiles = uploadedFileRepository.findByPublicationId(publicationId);
            if (!uploadedFiles.isEmpty()) {
                uploadedFileRepository.deleteAll(uploadedFiles);
                for (UploadedFile file : uploadedFiles) {
                    if (file.getStorageKey() != null && !file.getStorageKey().isBlank()) {
                        StorageTransactions.deleteAfterCommit(binaryStorage, file.getStorageKey());
                    }
                }
            }
        }

        personClaimInviteRepository.deleteByPublicationId(publicationId);
        personClaimRepository.deleteByPublicationId(publicationId);
        branchSyncRequestRepository.deleteByMasterPublicationIdOrBranchPublicationId(publicationId, publicationId);
    }
}
