package com.genealogy.server.repository;

import com.genealogy.server.model.PersonClaimInvite;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface PersonClaimInviteRepository extends JpaRepository<PersonClaimInvite, Long> {
    Optional<PersonClaimInvite> findByCode(String code);
    List<PersonClaimInvite> findByPublicationIdOrderByCreatedAtDesc(Long publicationId);
    void deleteByPublicationId(Long publicationId);

    @Modifying
    @Transactional
    @Query("UPDATE PersonClaimInvite i SET i.usedByUserId = :userId, i.usedAt = :usedAt " +
           "WHERE i.id = :id AND i.usedAt IS NULL AND i.expiresAt > :usedAt")
    int markUsedIfUnused(Long id, Long userId, LocalDateTime usedAt);

    @Modifying
    @Transactional
    @Query("DELETE FROM PersonClaimInvite i " +
           "WHERE i.publicationId = :publicationId AND i.personDbId = :personDbId AND i.usedAt IS NULL")
    int deleteUnusedByPublicationIdAndPersonDbId(Long publicationId, Long personDbId);

    long countByPublicationIdAndUsedAtIsNullAndExpiresAtAfter(Long publicationId, LocalDateTime now);
}
