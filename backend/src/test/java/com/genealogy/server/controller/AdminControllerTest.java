package com.genealogy.server.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.dto.ConsistencyReport;
import com.genealogy.server.model.User;
import com.genealogy.server.service.AuditLogService;
import com.genealogy.server.service.BackupService;
import com.genealogy.server.service.ConsistencyService;
import com.genealogy.server.service.PhotoService;
import com.genealogy.server.service.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.mock.web.MockMultipartFile;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AdminController.class,
            excludeAutoConfiguration = SecurityAutoConfiguration.class)
@Import({ WebConfig.class, CurrentUserResolver.class, WebMvcSecurityTestMocks.class })
@TestPropertySource(properties = "app.backup.max-restore-size-bytes=3")
@WithMockUser
public class AdminControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private UserService userService;

    @MockBean
    private AuditLogService auditLogService;

    @MockBean
    private BackupService backupService;

    @MockBean
    private ConsistencyService consistencyService;

    @MockBean
    private PhotoService photoService;

    @Test
    public void testListUsers() throws Exception {
        User user1 = new User();
        user1.setId(1L);
        user1.setUsername("alice");
        user1.setNickname("Alice");
        user1.setRole("ADMIN");

        User user2 = new User();
        user2.setId(2L);
        user2.setUsername("bob");
        user2.setNickname("Bob");
        user2.setRole("USER");

        when(userService.listUsers("", "", PageRequest.of(0, 50)))
                .thenReturn(new PageImpl<>(List.of(user1, user2), PageRequest.of(0, 50), 2));
        when(userService.getAvatarUrls(anyList())).thenReturn(Map.of());

        mockMvc.perform(get("/api/admin/users")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.items").isArray())
                .andExpect(jsonPath("$.data.items[0].id").value(1))
                .andExpect(jsonPath("$.data.items[0].username").value("alice"))
                .andExpect(jsonPath("$.data.items[0].nickname").value("Alice"))
                .andExpect(jsonPath("$.data.items[0].role").value("ADMIN"))
                .andExpect(jsonPath("$.data.items[1].id").value(2))
                .andExpect(jsonPath("$.data.items[1].username").value("bob"))
                .andExpect(jsonPath("$.data.items[1].nickname").value("Bob"))
                .andExpect(jsonPath("$.data.items[1].role").value("USER"))
                .andExpect(jsonPath("$.data.total").value(2))
                .andExpect(jsonPath("$.data.totalPages").value(1));
    }

    @Test
    public void testCreateUser() throws Exception {
        User createdUser = new User();
        createdUser.setId(3L);
        createdUser.setUsername("newuser");
        createdUser.setNickname("New User");
        createdUser.setRole("USER");

        when(userService.createUser("newuser", "Strong123", "New User", "USER"))
                .thenReturn(createdUser);
        doNothing().when(auditLogService).record(anyString(), anyString(), anyString(), any(), any());

        mockMvc.perform(post("/api/admin/users")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(
                        new java.util.LinkedHashMap<>() {{
                            put("username", "newuser");
                            put("password", "Strong123");
                            put("nickname", "New User");
                        }}
                )))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.id").value(3))
                .andExpect(jsonPath("$.data.username").value("newuser"))
                .andExpect(jsonPath("$.data.nickname").value("New User"));

        verify(auditLogService).record(eq("admin"), eq("ADMIN_CREATE_USER"), contains("newuser"), eq("user"), eq(3L));
    }

    @Test
    public void testCreateUserRejectsWeakPassword() throws Exception {
        mockMvc.perform(post("/api/admin/users")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"weakuser\",\"password\":\"1234\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("密码长度需为8-100位")));

        verify(userService, never()).createUser(eq("weakuser"), anyString(), any(), anyString());
    }

    @Test
    public void testDeleteUser() throws Exception {
        User targetUser = new User();
        targetUser.setId(1L);
        targetUser.setUsername("alice");

        when(userService.findById(1L)).thenReturn(Optional.of(targetUser));
        doNothing().when(userService).deleteUser(1L);
        doNothing().when(auditLogService).record(anyString(), anyString(), anyString(), any(), any());

        mockMvc.perform(delete("/api/admin/users/1")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200));

        verify(userService).deleteUser(1L);
        verify(auditLogService).record(eq("admin"), eq("ADMIN_DELETE_USER"), contains("alice"), eq("user"), eq(1L));
    }

    @Test
    public void testResetPassword() throws Exception {
        doNothing().when(userService).resetPassword(1L, "Strong123");
        doNothing().when(auditLogService).record(anyString(), anyString(), anyString(), any(), any());

        mockMvc.perform(put("/api/admin/users/1/password")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"Strong123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200));

        verify(userService).resetPassword(1L, "Strong123");
        verify(auditLogService).record(eq("admin"), eq("ADMIN_RESET_PASSWORD"), contains("1"), eq("user"), eq(1L));
    }

    @Test
    public void testResetPasswordRejectsWeakPassword() throws Exception {
        mockMvc.perform(put("/api/admin/users/1/password")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"weak\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("密码长度需为8-100位")));

        verify(userService, never()).resetPassword(eq(1L), anyString());
    }

    @Test
    public void testAdminCannotCreateAdminAccount() throws Exception {
        when(userService.isSuperAdmin("admin")).thenReturn(false);

        mockMvc.perform(post("/api/admin/users")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"newadmin\",\"password\":\"Strong123\",\"role\":\"ADMIN\"}"))
                .andExpect(status().isForbidden());

        verify(userService, never()).createUser(anyString(), anyString(), any(), anyString());
    }

    @Test
    public void testAdminCannotDeleteAdminOrSelf() throws Exception {
        User otherAdmin = new User();
        otherAdmin.setId(2L);
        otherAdmin.setUsername("otheradmin");
        otherAdmin.setRole("ADMIN");

        when(userService.isSuperAdmin("admin")).thenReturn(false);
        when(userService.findById(2L)).thenReturn(Optional.of(otherAdmin));

        mockMvc.perform(delete("/api/admin/users/2")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isForbidden());

        verify(userService, never()).deleteUser(2L);
        verify(auditLogService, never()).record(anyString(), eq("ADMIN_DELETE_USER"), anyString(), any(), any());
    }

    @Test
    public void testAdminCannotResetAdminPassword() throws Exception {
        User otherAdmin = new User();
        otherAdmin.setId(2L);
        otherAdmin.setUsername("otheradmin");
        otherAdmin.setRole("ADMIN");

        when(userService.isSuperAdmin("admin")).thenReturn(false);
        when(userService.findById(2L)).thenReturn(Optional.of(otherAdmin));

        mockMvc.perform(put("/api/admin/users/2/password")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"newPassword\":\"Strong123\"}"))
                .andExpect(status().isForbidden());

        verify(userService, never()).resetPassword(eq(2L), anyString());
    }

    @Test
    public void testChangeRole() throws Exception {
        doNothing().when(userService).changeUserRole(1L, "ADMIN");
        doNothing().when(auditLogService).record(anyString(), anyString(), anyString(), any(), any());

        mockMvc.perform(put("/api/admin/users/1/role")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"ADMIN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200));

        verify(userService).changeUserRole(1L, "ADMIN");
        verify(auditLogService).record(eq("admin"), eq("ADMIN_CHANGE_ROLE"), contains("ADMIN"), eq("user"), eq(1L));
    }

    @Test
    public void testChangeRoleRejectsNullBody() throws Exception {
        mockMvc.perform(put("/api/admin/users/1/role")
                .requestAttr("currentUsername", "admin")
                .contentType(MediaType.APPLICATION_JSON)
                .content("null"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(400));

        verify(userService, never()).changeUserRole(anyLong(), anyString());
    }

    @Test
    public void testCheckConsistency() throws Exception {
        ConsistencyReport report = new ConsistencyReport();
        report.setTotalIssues(0);

        when(consistencyService.runCheck()).thenReturn(report);

        mockMvc.perform(get("/api/admin/check-consistency")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.totalIssues").value(0));
    }

    @Test
    public void testRestoreRejectsOversizedSqlFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "backup.sql", "application/sql", "1234".getBytes());

        mockMvc.perform(multipart("/api/admin/restore")
                .file(file)
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(400));

        verify(backupService, never()).restoreDatabase(any());
    }
}
