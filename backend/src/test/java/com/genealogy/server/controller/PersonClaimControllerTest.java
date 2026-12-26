package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.PersonClaimService;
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

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = PersonClaimController.class,
        excludeAutoConfiguration = SecurityAutoConfiguration.class)
@Import({WebConfig.class, CurrentUserResolver.class, WebMvcSecurityTestMocks.class})
@WithMockUser
class PersonClaimControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private PersonClaimService claimService;

    @MockBean
    private PublicationAuthorizationService authorizationService;

    @Autowired
    private UserRepository userRepository;

    private User adminUser;

    @BeforeEach
    void setUp() {
        adminUser = new User();
        adminUser.setId(1L);
        adminUser.setUsername("admin");
        adminUser.setRole("ADMIN");
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(adminUser));
    }

    @Test
    void createInviteShouldReturnInviteCode() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(7L), eq(AccessPermission.MANAGE_ACCESS));
        when(claimService.createInvite(7L, 10L, 1L))
                .thenReturn(Map.of("code", "ABCD2345", "personName", "张三"));

        mockMvc.perform(post("/api/publications/7/claims/invites")
                        .requestAttr("currentUsername", "admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personDbId\":10}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.code").value("ABCD2345"));
    }

    @Test
    void submitClaimRequiresReadPermissionBeforeCallingService() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(7L), eq(AccessPermission.READ_REDACTED));
        when(claimService.submitClaimRequest(7L, 10L, 1L, "I am this person"))
                .thenReturn(Map.of("claimId", 100L, "personName", "张三"));

        mockMvc.perform(post("/api/publications/7/claims")
                        .requestAttr("currentUsername", "admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personDbId\":10,\"verifyNote\":\"I am this person\"}"))
                .andExpect(status().isOk());

        verify(authorizationService).require(any(UserSubject.class), eq(7L), eq(AccessPermission.READ_REDACTED));
        verify(claimService).submitClaimRequest(7L, 10L, 1L, "I am this person");
    }

    @Test
    void submitClaimDoesNotCallServiceWithoutReadPermission() throws Exception {
        doThrow(new com.genealogy.server.exception.ForbiddenException("forbidden"))
                .when(authorizationService).require(any(UserSubject.class), eq(7L), eq(AccessPermission.READ_REDACTED));

        mockMvc.perform(post("/api/publications/7/claims")
                        .requestAttr("currentUsername", "admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personDbId\":10}"))
                .andExpect(status().isForbidden());

        verify(claimService, never()).submitClaimRequest(any(), any(), any(), any());
    }

    @Test
    void redeemInviteShouldBindClaim() throws Exception {
        when(claimService.redeemInvite("ABCD2345", 1L))
                .thenReturn(Map.of("claimId", 100L, "status", "ACTIVE"));

        mockMvc.perform(post("/api/claims/redeem")
                        .requestAttr("currentUsername", "admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"ABCD2345\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.status").value("ACTIVE"));
    }

    @Test
    void listClaimsShouldReturnClaims() throws Exception {
        doNothing().when(authorizationService).require(any(UserSubject.class), eq(7L), eq(AccessPermission.MANAGE_ACCESS));
        when(claimService.listClaims(7L)).thenReturn(List.of(Map.of("id", 1L, "status", "PENDING")));

        mockMvc.perform(get("/api/publications/7/claims")
                        .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data[0].status").value("PENDING"));
    }
}
