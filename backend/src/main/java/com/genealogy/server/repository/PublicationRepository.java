package com.genealogy.server.repository;

import com.genealogy.server.model.Publication;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import jakarta.persistence.LockModeType;

@Repository
public interface PublicationRepository extends JpaRepository<Publication, Long> {
    List<Publication> findByUserIdOrderByUpdatedAtDesc(Long userId);

    @Lock(LockModeType.OPTIMISTIC)
    Optional<Publication> findWithOptimisticLockById(Long id);
}
