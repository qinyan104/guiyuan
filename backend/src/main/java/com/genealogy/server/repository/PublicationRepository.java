package com.genealogy.server.repository;

import com.genealogy.server.model.Publication;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import jakarta.persistence.LockModeType;

@Repository
public interface PublicationRepository extends JpaRepository<Publication, Long> {
    List<Publication> findByUserIdOrderByUpdatedAtDesc(Long userId);

    @Query("SELECT p FROM Publication p WHERE p.userId = :userId OR EXISTS "
            + "(SELECT a.id FROM PublicationAccess a WHERE a.publicationId = p.id AND a.userId = :userId "
            + "AND a.role IN ('OWNER', 'EDITOR', 'VIEWER'))")
    List<Publication> findAccessibleByUserId(@Param("userId") Long userId);

    @Lock(LockModeType.OPTIMISTIC)
    Optional<Publication> findWithOptimisticLockById(Long id);
}
