package com.genealogy.server.repository;

import com.genealogy.server.model.FamilyPhoto;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface FamilyPhotoRepository extends JpaRepository<FamilyPhoto, Long> {
    List<FamilyPhoto> findByPublicationIdOrderByTakenYearDescCreatedAtDesc(Long publicationId);
    Optional<FamilyPhoto> findByIdAndPublicationId(Long id, Long publicationId);
}
