package com.genealogy.server.repository;

import com.genealogy.server.model.PersonClaimInvite;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PersonClaimInviteRepository extends JpaRepository<PersonClaimInvite, Long> {
    Optional<PersonClaimInvite> findByCode(String code);
    List<PersonClaimInvite> findByPublicationIdOrderByCreatedAtDesc(Long publicationId);
}
