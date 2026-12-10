package com.genealogy.server.repository;

import com.genealogy.server.model.Photo;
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
    interface AccessMetadata {
        Long getPhotoId();
        Long getPublicationId();
        Boolean getDeceased();
    }

    @Query("SELECT photo.id AS photoId, person.publicationId AS publicationId, person.deceased AS deceased "
            + "FROM Photo photo JOIN Person person ON photo.personDbId = person.id WHERE photo.id IN :ids")
    List<AccessMetadata> findAccessMetadataByIdIn(@Param("ids") Collection<Long> ids);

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
