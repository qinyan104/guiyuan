package com.genealogy.server.repository;

import com.genealogy.server.model.Publication;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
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

    /**
     * 原子推进整谱修订号。
     *
     * 人物行级编辑不能用实体保存来推进 revision：JPA 的 @Version 乐观锁会让
     * 并发事务相互失败，重新变成粗粒度冲突。这里直接对修订号做自增，
     * 同时保持 ETag / 整谱缓存依旧能感知到变化。
     */
    @Modifying
    @Query(value = "UPDATE publications SET revision = COALESCE(revision, 0) + 1, updated_at = CURRENT_TIMESTAMP "
            + "WHERE id = :id", nativeQuery = true)
    int bumpRevision(@Param("id") Long id);

    @Query(value = "SELECT revision FROM publications WHERE id = :id", nativeQuery = true)
    Optional<Long> findRevisionValueById(@Param("id") Long id);
}
