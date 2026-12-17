package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.AuditLogService;
import com.genealogy.server.service.BranchStewardshipService;
import com.genealogy.server.service.PublicationAuthorizationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = BranchStewardshipController.class,
        excludeAutoConfiguration = SecurityAutoConfiguration.class)
@Import({WebConfig.class, CurrentUserResolver.class, WebMvcSecurityTestMocks.class})
@WithMockUser
class BranchStewardshipControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private BranchStewardshipService stewardshipService;

    @MockBean
    private PublicationAuthorizationService authorizationService;

    @MockBean
    private AuditLogService auditLogService;

    @Autowired
    private UserRepository userRepository;

    @BeforeEach
    void setUp() {
        User admin = new User();
        admin.setId(1L);
        admin.setUsername("admin");
        admin.setRole("ADMIN");
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(admin));
    }

    @Test
    void splitBranchReturnsNewBranchMetadata() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(1L), eq(AccessPermission.MANAGE_ACCESS));
        when(stewardshipService.splitBranch(eq(1L), eq("p2"), eq("二房支谱"), eq(9L), any(UserSubject.class)))
                .thenReturn(Map.of("branchPublicationId", 20L, "mountPersonId", "p2"));

        mockMvc.perform(post("/api/publications/1/branches/split")
                        .requestAttr("currentUsername", "admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"rootPersonId\":\"p2\",\"branchTitle\":\"二房支谱\",\"stewardUserId\":9}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.branchPublicationId").value(20));
    }

    @Test
    void mountSourceMasksMasterMetadataWithoutMasterAccess() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(20L), eq(AccessPermission.READ_FULL));
        when(authorizationService.can(any(UserSubject.class), eq(99L), eq(AccessPermission.READ_FULL))).thenReturn(false);
        Map<String, Object> source = new LinkedHashMap<>();
        source.put("masterPublicationId", 99L);
        source.put("masterTitle", "总谱标题");
        source.put("mountPersonId", "p2");
        source.put("mountPersonName", "张三");
        when(stewardshipService.resolveMountSource(20L)).thenReturn(source);

        mockMvc.perform(get("/api/publications/20/mount-source")
                        .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.masterPublicationId").value(99))
                .andExpect(jsonPath("$.data.mountPersonId").value("p2"))
                .andExpect(jsonPath("$.data.masterTitle").doesNotExist())
                .andExpect(jsonPath("$.data.mountPersonName").doesNotExist());
    }

    @Test
    void mountSourceKeepsMasterMetadataWhenUserCanReadMaster() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(20L), eq(AccessPermission.READ_FULL));
        when(authorizationService.can(any(UserSubject.class), eq(99L), eq(AccessPermission.READ_FULL))).thenReturn(true);
        Map<String, Object> source = new LinkedHashMap<>();
        source.put("masterPublicationId", 99L);
        source.put("masterTitle", "总谱标题");
        source.put("mountPersonId", "p2");
        source.put("mountPersonName", "张三");
        when(stewardshipService.resolveMountSource(20L)).thenReturn(source);

        mockMvc.perform(get("/api/publications/20/mount-source")
                        .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.masterTitle").value("总谱标题"))
                .andExpect(jsonPath("$.data.mountPersonName").value("张三"));
    }

    @Test
    void acceptForceOverwriteRequiresManageAccessAndRecordsAudit() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(1L), eq(AccessPermission.MANAGE_ACCESS));
        when(stewardshipService.acceptSyncRequest(eq(1L), eq(5L), any(UserSubject.class), eq(true)))
                .thenReturn(Map.of("id", 5L, "status", "ACCEPTED"));

        mockMvc.perform(post("/api/publications/1/sync-requests/5/accept?force=true")
                        .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACCEPTED"));

        org.mockito.Mockito.verify(auditLogService)
                .record(eq("admin"), eq("BRANCH_FORCE_OVERWRITE"), org.mockito.ArgumentMatchers.contains("#5"), eq(1L));
    }

    @Test
    void listSyncRequestsReturnsPendingItems() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(1L), eq(AccessPermission.MANAGE_ACCESS));
        when(stewardshipService.listSyncRequests(1L))
                .thenReturn(List.of(Map.of("id", 5L, "status", "PENDING")));

        mockMvc.perform(get("/api/publications/1/sync-requests")
                        .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data[0].status").value("PENDING"));
    }
}
