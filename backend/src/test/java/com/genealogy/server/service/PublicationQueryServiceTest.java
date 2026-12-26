package com.genealogy.server.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.dto.PublicationDetailResponse;
import com.genealogy.server.dto.PublicationListResponse;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.AuditLog;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.repository.AuditLogRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PublicationQueryServiceTest {

    private PublicationRepository publicationRepository;
    private PublicationAccessRepository accessRepository;
    private AuditLogRepository auditLogRepository;
    private PublicationTreeLoader treeLoader;
    private PublicationQueryService queryService;

    @BeforeEach
    void setUp() {
        publicationRepository = mock(PublicationRepository.class);
        accessRepository = mock(PublicationAccessRepository.class);
        auditLogRepository = mock(AuditLogRepository.class);
        treeLoader = mock(PublicationTreeLoader.class);
        queryService = new PublicationQueryService(
                publicationRepository, accessRepository, auditLogRepository, new ObjectMapper(), treeLoader
        );
    }

    @Test
    void listPublicationsReturnsEmptyWhenUserHasNoOwnedOrSharedPublications() {
        when(accessRepository.findByUserId(1L)).thenReturn(List.of());
        when(publicationRepository.findByUserIdOrderByUpdatedAtDesc(1L)).thenReturn(List.of());

        assertThat(queryService.listPublications(1L)).isEmpty();
    }

    @Test
    void listPublicationsSortsByUpdatedAtDescMergesLatestAuditAndTruncatesLongDescription() {
        Publication older = new Publication();
        older.setId(1L);
        older.setUserId(10L);
        older.setTitle("老谱");
        older.setUpdatedAt(LocalDateTime.of(2025, 1, 1, 10, 0));
        older.setPublicationInfoJson("{\"description\":\"" + "修谱简介".repeat(30) + "\"}");

        Publication newer = new Publication();
        newer.setId(2L);
        newer.setUserId(20L);
        newer.setTitle("新谱");
        newer.setUpdatedAt(LocalDateTime.of(2026, 6, 1, 10, 0));

        PublicationAccess shared = new PublicationAccess();
        shared.setPublicationId(2L);
        shared.setUserId(10L);
        shared.setRole("EDITOR");

        AuditLog oldLog = new AuditLog();
        oldLog.setTargetId(1L);
        oldLog.setUsername("u1");
        oldLog.setAction("CREATE_PUB");
        oldLog.setCreatedAt(LocalDateTime.of(2025, 1, 1, 10, 0));

        AuditLog latestLog = new AuditLog();
        latestLog.setTargetId(1L);
        latestLog.setUsername("u2");
        latestLog.setAction("UPDATE_PUB");
        latestLog.setCreatedAt(LocalDateTime.of(2025, 2, 1, 10, 0));

        when(accessRepository.findByUserId(10L)).thenReturn(List.of(shared));
        when(publicationRepository.findByUserIdOrderByUpdatedAtDesc(10L)).thenReturn(List.of(older));
        when(publicationRepository.findAccessibleByUserId(10L)).thenReturn(List.of(older, newer));
        when(auditLogRepository.findLatestByTargetIds(eq("publication"), eq(Set.of(1L, 2L)), any()))
                .thenReturn(List.of(oldLog, latestLog));

        List<PublicationListResponse> list = queryService.listPublications(10L);

        assertThat(list).hasSize(2);
        assertThat(list.get(0).id()).isEqualTo(2L);
        assertThat(list.get(0).accessRole()).isEqualTo("EDITOR");
        assertThat(list.get(1).id()).isEqualTo(1L);
        assertThat(list.get(1).accessRole()).isEqualTo("OWNER");
        assertThat(list.get(1).lastUpdatedBy()).isEqualTo("u2");
        assertThat(list.get(1).description()).endsWith("...");
        assertThat(list.get(1).description().length()).isEqualTo(83);
    }

    @Test
    void loadPublicationThrowsNotFoundAndRespectsExpandMountsFlag() {
        when(publicationRepository.findById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> queryService.loadPublication(99L)).isInstanceOf(NotFoundException.class);

        Publication pub = new Publication();
        pub.setId(5L);
        pub.setTitle("张氏家谱");
        pub.setFocusFamilyId("f1");
        when(publicationRepository.findById(5L)).thenReturn(Optional.of(pub));

        PublicationDetailResponse res = queryService.loadPublication(5L);
        assertThat(res.id()).isEqualTo(5L);
        verify(treeLoader).loadFederatedData(eq(5L), eq(3), eq(""), anyMap(), anyMap(), eq(null), eq(false));
    }
}
