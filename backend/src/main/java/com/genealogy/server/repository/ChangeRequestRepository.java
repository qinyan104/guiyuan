package com.genealogy.server.repository;

import com.genealogy.server.model.ChangeRequest;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ChangeRequestRepository extends JpaRepository<ChangeRequest, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT cr FROM ChangeRequest cr WHERE cr.id = :id")
    Optional<ChangeRequest> findByIdForUpdate(@Param("id") Long id);

    List<ChangeRequest> findByPublicationIdAndStatus(Long publicationId, String status);
    List<ChangeRequest> findByPublicationId(Long publicationId);
    Optional<ChangeRequest> findByIdAndPublicationId(Long id, Long publicationId);
    List<ChangeRequest> findByPersonDbIdAndStatus(Long personDbId, String status);
    boolean existsByPersonDbIdAndStatus(Long personDbId, String status);
}
