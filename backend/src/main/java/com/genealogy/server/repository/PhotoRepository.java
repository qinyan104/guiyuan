package com.genealogy.server.repository;

import com.genealogy.server.model.Photo;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.Optional;
import java.util.List;

@Repository
public interface PhotoRepository extends JpaRepository<Photo, Long> {
    interface StorageReference {
        Long getPhotoId();
        Long getPersonDbId();
        String getStorageKey();
    }

    interface AccessMetadata {
        Long getPhotoId();
        Long getPublicationId();
        Boolean getDeceased();
    }

    @Query("SELECT photo.id AS photoId, person.publicationId AS publicationId, person.deceased AS deceased "
            + "FROM Photo photo JOIN Person person ON photo.personDbId = person.id WHERE photo.id IN :ids")
    List<AccessMetadata> findAccessMetadataByIdIn(@Param("ids") Collection<Long> ids);

    @Query("SELECT p.id FROM Photo p WHERE p.storageKey IS NULL AND p.data IS NOT NULL ORDER BY p.id")
    List<Long> findLegacyBlobPhotoIds(Pageable pageable);

    @Query("SELECT COUNT(p) FROM Photo p WHERE p.storageKey IS NULL AND p.data IS NOT NULL")
    long countLegacyBlobPhotos();

    @Query("SELECT COUNT(p) FROM Photo p WHERE p.storageKey IS NOT NULL")
    long countExternalStoragePhotos();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Photo p WHERE p.id = :id")
    Optional<Photo> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p.id AS photoId, p.personDbId AS personDbId, p.storageKey AS storageKey FROM Photo p WHERE p.id = :id")
    Optional<StorageReference> findStorageReferenceByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p.id AS photoId, p.personDbId AS personDbId, p.storageKey AS storageKey FROM Photo p "
            + "WHERE p.personDbId IN :personDbIds ORDER BY p.id")
    List<StorageReference> findStorageReferencesByPersonDbIds(@Param("personDbIds") Collection<Long> personDbIds);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p.id AS photoId, p.personDbId AS personDbId, p.storageKey AS storageKey FROM Photo p JOIN Person person ON p.personDbId = person.id "
            + "WHERE person.publicationId = :publicationId ORDER BY p.id")
    List<StorageReference> findStorageReferencesByPublicationId(@Param("publicationId") Long publicationId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p.id AS photoId, p.personDbId AS personDbId, p.storageKey AS storageKey FROM Photo p JOIN Person person ON p.personDbId = person.id "
            + "JOIN Publication publication ON person.publicationId = publication.id "
            + "WHERE publication.userId = :userId ORDER BY p.id")
    List<StorageReference> findStorageReferencesByOwnerUserId(@Param("userId") Long userId);

    @Modifying
    @Query("DELETE FROM Photo p WHERE p.personDbId IN (SELECT person.id FROM Person person "
            + "WHERE person.publicationId IN (SELECT publication.id FROM Publication publication "
            + "WHERE publication.userId = :userId))")
    void deleteByOwnerUserId(@Param("userId") Long userId);

    Optional<Photo> findByPersonDbId(Long personDbId);
    void deleteByPersonDbId(Long personDbId);

    @Modifying
    @Query("DELETE FROM Photo p WHERE p.personDbId IN :personDbIds")
    void deleteByPersonDbIdIn(@Param("personDbIds") Collection<Long> personDbIds);

    @Modifying
    @Query("DELETE FROM Photo p WHERE p.personDbId IN (SELECT person.id FROM Person person WHERE person.publicationId = :publicationId)")
    void deleteByPublicationId(@Param("publicationId") Long publicationId);

    @Query("SELECT p.personDbId FROM Photo p WHERE p.id = :id")
    Optional<Long> findPersonDbIdById(@Param("id") Long id);

    @Modifying
    @Query("UPDATE Photo p SET p.personDbId = :personDbId WHERE p.id = :id")
    int updatePersonDbId(@Param("id") Long id, @Param("personDbId") Long personDbId);
}
