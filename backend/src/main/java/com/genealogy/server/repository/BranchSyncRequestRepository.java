package com.genealogy.server.repository;

import com.genealogy.server.model.BranchSyncRequest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface BranchSyncRequestRepository extends JpaRepository<BranchSyncRequest, Long> {
    List<BranchSyncRequest> findByMasterPublicationIdOrderByCreatedAtDesc(Long masterPublicationId);
    List<BranchSyncRequest> findByBranchPublicationIdOrderByCreatedAtDesc(Long branchPublicationId);
    Optional<BranchSyncRequest> findFirstByBranchPublicationIdAndMasterPublicationIdAndMountPersonIdAndTargetRevisionAndStatusOrderByIdAsc(
            Long branchPublicationId, Long masterPublicationId, String mountPersonId, Long targetRevision, String status);
    void deleteByMasterPublicationIdOrBranchPublicationId(Long masterPublicationId, Long branchPublicationId);
}
