package com.genealogy.server.repository;

import com.genealogy.server.model.Person;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface PersonRepository extends JpaRepository<Person, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Person p WHERE p.id = :id")
    Optional<Person> findByIdForUpdate(@Param("id") Long id);

    List<Person> findByPublicationId(Long publicationId);
    Optional<Person> findByPublicationIdAndPersonId(Long publicationId, String personId);

    /** 单人编辑先锁住本人物行，再比对 row_version，避免与远亲的编辑互相干扰。 */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Person p WHERE p.publicationId = :publicationId AND p.personId = :personId")
    Optional<Person> findByPublicationIdAndPersonIdForUpdate(@Param("publicationId") Long publicationId,
                                                             @Param("personId") String personId);
    boolean existsByIsMountPointTrueAndTargetPublicationId(Long targetPublicationId);
    boolean existsByPublicationIdAndId(Long publicationId, Long id);
    List<Person> findByIsMountPointTrueAndTargetPublicationId(Long targetPublicationId);
    long countByPublicationId(Long publicationId);

    @Query("SELECT p FROM Person p WHERE p.publicationId IN :pubIds "
            + "AND LOWER(p.name) LIKE LOWER(CONCAT('%', :query, '%')) ESCAPE '!' "
            + "ORDER BY CASE WHEN LOWER(p.name) LIKE LOWER(CONCAT(:query, '%')) ESCAPE '!' THEN 0 ELSE 1 END, "
            + "LOWER(p.name), p.id")
    List<Person> searchByNameInPublications(@Param("pubIds") Collection<Long> pubIds,
                                            @Param("query") String query,
                                            org.springframework.data.domain.Pageable pageable);

    @Modifying
    @Transactional
    @Query("DELETE FROM Person p WHERE p.publicationId = :publicationId")
    void deleteByPublicationId(@Param("publicationId") Long publicationId);
}
