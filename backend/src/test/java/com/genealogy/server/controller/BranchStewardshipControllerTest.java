package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.UserRepository;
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
