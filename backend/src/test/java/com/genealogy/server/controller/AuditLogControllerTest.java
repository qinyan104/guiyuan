package com.genealogy.server.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.model.AuditLog;
import com.genealogy.server.repository.AuditLogRepository;
import com.genealogy.server.service.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AuditLogController.class,
            excludeAutoConfiguration = SecurityAutoConfiguration.class)
@Import({ WebConfig.class, CurrentUserResolver.class, WebMvcSecurityTestMocks.class })
@WithMockUser
public class AuditLogControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private AuditLogRepository auditLogRepository;

    @MockBean
    private UserService userService;

    private AuditLog createAuditLog(Long id, String username, String action, String detail) {
        AuditLog log = new AuditLog();
        log.setId(id);
        log.setUsername(username);
        log.setAction(action);
        log.setDetail(detail);
        log.setCreatedAt(LocalDateTime.of(2024, 1, 15, 10, 30, 0));
        return log;
    }

    @Test
    public void testListLogs() throws Exception {
        when(userService.isSuperAdmin("superadmin")).thenReturn(true);

        AuditLog log1 = createAuditLog(1L, "admin", "ADMIN_CREATE_USER", "创建用户「alice」");
        AuditLog log2 = createAuditLog(2L, "admin", "ADMIN_DELETE_USER", "删除用户 #3");
        Page<AuditLog> logPage = new PageImpl<>(List.of(log1, log2));

        when(auditLogRepository.findAllByOrderByCreatedAtDesc(any(Pageable.class)))
                .thenReturn(logPage);

        mockMvc.perform(get("/api/admin/logs")
                .requestAttr("currentUsername", "superadmin")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data").isArray())
                .andExpect(jsonPath("$.data[0].id").value(1))
                .andExpect(jsonPath("$.data[0].username").value("admin"))
                .andExpect(jsonPath("$.data[0].action").value("ADMIN_CREATE_USER"))
                .andExpect(jsonPath("$.data[0].detail").value("创建用户「alice」"))
                .andExpect(jsonPath("$.data[1].id").value(2))
                .andExpect(jsonPath("$.data[1].action").value("ADMIN_DELETE_USER"));
    }

    @Test
    public void testListLogsWithPagination() throws Exception {
        when(userService.isSuperAdmin("superadmin")).thenReturn(true);

        Page<AuditLog> logPage = new PageImpl<>(List.of());
        when(auditLogRepository.findAllByOrderByCreatedAtDesc(any(Pageable.class)))
                .thenReturn(logPage);

        mockMvc.perform(get("/api/admin/logs")
                .param("page", "1")
                .param("size", "20")
                .requestAttr("currentUsername", "superadmin")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data").isArray())
                .andExpect(jsonPath("$.data").isEmpty());
    }

    @Test
    public void testListLogsRedactsSensitivePublicationDiffDetails() throws Exception {
        when(userService.isSuperAdmin("superadmin")).thenReturn(true);
        AuditLog sensitive = createAuditLog(3L, "editor", "UPDATE_PERSON", "[{\"field\":\"name\",\"newValue\":\"张三\"}]");
        when(auditLogRepository.findAllByOrderByCreatedAtDesc(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(sensitive)));

        mockMvc.perform(get("/api/admin/logs")
                .requestAttr("currentUsername", "superadmin")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].detail").value("[族谱内容变更详情已脱敏]"));
    }

    @Test
    public void testListLogsForbiddenForNonSuperAdmin() throws Exception {
        when(userService.isSuperAdmin("admin")).thenReturn(false);

        mockMvc.perform(get("/api/admin/logs")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isForbidden());
    }
}
