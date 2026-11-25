package com.genealogy.server.repository;

import com.genealogy.server.model.BranchSyncRequest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface BranchSyncRequestRepository extends JpaRepository<BranchSyncRequest, Long> {
    List<BranchSyncRequest> findByMasterPublicationIdOrderByCreatedAtDesc(Long masterPublicationId);
    List<BranchSyncRequest> findByBranchPublicationIdOrderByCreatedAtDesc(Long branchPublicationId);
}
