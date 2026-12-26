package com.genealogy.server.service;

import com.genealogy.server.model.AuditLog;
import com.genealogy.server.repository.AuditLogRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuditLogServiceTest {

    private AuditLogRepository repository;
    private AuditLogService auditLogService;

    @BeforeEach
    void setUp() {
        repository = mock(AuditLogRepository.class);
        auditLogService = new AuditLogService(repository);
        SecurityContextHolder.clearContext();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void recordsExplicitUsernameAndDefaultPublicationTargetType() {
        auditLogService.record("admin", "UPDATE_PUB", "更新族谱", 42L);

        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(repository).save(captor.capture());
        AuditLog saved = captor.getValue();
        assertThat(saved.getUsername()).isEqualTo("admin");
        assertThat(saved.getAction()).isEqualTo("UPDATE_PUB");
        assertThat(saved.getDetail()).isEqualTo("更新族谱");
        assertThat(saved.getTargetType()).isEqualTo("publication");
        assertThat(saved.getTargetId()).isEqualTo(42L);
    }

    @Test
    void fallsBackToSecurityContextThenSystemWhenUsernameBlank() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("ctxUser", null, List.of()));
        auditLogService.record("  ", "LOGIN", "登录");

        ArgumentCaptor<AuditLog> captor = ArgumentCaptor.forClass(AuditLog.class);
        verify(repository).save(captor.capture());
        assertThat(captor.getValue().getUsername()).isEqualTo("ctxUser");
        assertThat(captor.getValue().getTargetType()).isNull();

        SecurityContextHolder.clearContext();
        auditLogService.record(null, "CLEANUP", "定时任务");
        verify(repository, org.mockito.Mockito.times(2)).save(captor.capture());
        assertThat(captor.getValue().getUsername()).isEqualTo("system");
    }

    @Test
    void swallowsRepositoryRuntimeExceptionSoBusinessFlowNeverBreaks() {
        when(repository.save(any())).thenThrow(new RuntimeException("DB down"));
        assertThatCode(() -> auditLogService.record("admin", "DELETE_PUB", "删除", 1L))
                .doesNotThrowAnyException();
    }
}
