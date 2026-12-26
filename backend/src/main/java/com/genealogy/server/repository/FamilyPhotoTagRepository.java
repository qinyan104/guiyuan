package com.genealogy.server.repository;

import com.genealogy.server.model.FamilyPhotoTag;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface FamilyPhotoTagRepository extends JpaRepository<FamilyPhotoTag, Long> {
    List<FamilyPhotoTag> findByPhotoIdInOrderByIdAsc(List<Long> photoIds);
    List<FamilyPhotoTag> findByPhotoIdOrderByIdAsc(Long photoId);
    Optional<FamilyPhotoTag> findByIdAndPhotoId(Long id, Long photoId);
    void deleteByPhotoId(Long photoId);
    void deleteByPhotoIdIn(Collection<Long> photoIds);
}
