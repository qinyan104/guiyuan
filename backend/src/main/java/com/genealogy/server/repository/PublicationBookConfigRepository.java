package com.genealogy.server.repository;

import com.genealogy.server.model.PublicationBookConfig;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PublicationBookConfigRepository extends JpaRepository<PublicationBookConfig, Long> {
}
