package com.genealogy.server.repository;

import com.genealogy.server.model.PersonClaim;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PersonClaimRepository extends JpaRepository<PersonClaim, Long> {
    List<PersonClaim> findByPublicationId(Long publicationId);
    List<PersonClaim> findByPublicationIdAndStatus(Long publicationId, String status);
    Optional<PersonClaim> findByPublicationIdAndPersonDbIdAndStatus(Long publicationId, Long personDbId, String status);
    Optional<PersonClaim> findByPublicationIdAndUserIdAndStatus(Long publicationId, Long userId, String status);
    List<PersonClaim> findAllByPublicationIdAndUserIdAndStatus(Long publicationId, Long userId, String status);
    Optional<PersonClaim> findByPublicationIdAndPersonDbIdAndUserIdAndStatus(Long publicationId, Long personDbId, Long userId, String status);
    Optional<PersonClaim> findFirstByUserIdAndStatusOrderByUpdatedAtDesc(Long userId, String status);
    List<PersonClaim> findByUserIdInAndStatus(Collection<Long> userIds, String status);
    void deleteByUserId(Long userId);
    void deleteByPublicationId(Long publicationId);
}
