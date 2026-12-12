package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.AuditLogRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.AuditLogService;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.service.PublicationViewProjector;
import com.genealogy.server.service.ShareLinkService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import com.genealogy.server.dto.UpdatePersonRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.autoconfigure.security.servlet.SecurityFilterAutoConfiguration;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Duration;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = PublicationController.class,
            excludeAutoConfiguration = {
                SecurityAutoConfiguration.class,
                SecurityFilterAutoConfiguration.class,
                UserDetailsServiceAutoConfiguration.class
            })
@Import({ WebConfig.class, CurrentUserResolver.class, WebMvcSecurityTestMocks.class })
class PublicationControllerWebTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private PublicationService publicationService;

    @Autowired
    private UserRepository userRepository;

    @MockBean
    private AuditLogRepository auditLogRepository;

    @MockBean
    private AuditLogService auditLogService;

    @MockBean
    private PublicationAuthorizationService authorizationService;

    @MockBean
    private ShareLinkService shareLinkService;

    @MockBean
    private PublicationViewProjector viewProjector;

    @MockBean
    private com.genealogy.server.service.PhotoService photoService;

    private User currentUser;

    @BeforeEach
    void setUp() {
        currentUser = new User();
        currentUser.setId(1L);
        currentUser.setUsername("testuser");
        currentUser.setRole("USER");

        when(userRepository.findByUsername("testuser")).thenReturn(Optional.of(currentUser));
    }

    @Test
    void updateReturnsConflictWhenClientRevisionIsStale() throws Exception {
        doThrow(new ConflictException("Publication is stale. Reload before saving."))
            .when(publicationService)
            .updatePublication(eq(100L), eq(3L), any(), any(), any(), any(), any());

        mockMvc.perform(put("/api/publications/100")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "title": "Clan Book",
                      "subtitle": "",
                      "revision": 3,
                      "publication": { "focusFamilyId": "", "people": {}, "families": {} },
                      "settings": {},
                      "info": {}
                    }
                    """))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value(409));
    }

    @Test
    void patchDelegatesToIncrementalSaveAndAudits() throws Exception {
        when(publicationService.patchPublication(eq(100L), any(), any(), any()))
            .thenReturn(new PublicationService.SaveResult(4L, "[]"));

        mockMvc.perform(put("/api/publications/100/patch")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "revision": 3,
                      "people": { "p1": { "id": "p1", "name": "张三", "gender": "male" } },
                      "deletedPersonIds": ["p2"]
                    }
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.newRevision").value(4));

        verify(authorizationService).require(any(), eq(100L), eq(AccessPermission.EDIT));
        verify(auditLogService).record(eq("testuser"), eq("UPDATE_PUB_PATCH"), any(), eq(100L));
    }

    @Test
    void patchWithoutRevisionIsRejected() throws Exception {
        mockMvc.perform(put("/api/publications/100/patch")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    { "people": { "p1": { "id": "p1", "name": "张三", "gender": "male" } } }
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    void detailReturnsCurrentAccessRoleForTheFrontendReadOnlyMode() throws Exception {
        com.genealogy.server.model.PublicationAccess access =
                new com.genealogy.server.model.PublicationAccess();
        access.setPublicationId(100L);
        access.setUserId(1L);
        access.setRole("VIEWER");
        access.setRedactionProfile("{}");
        when(authorizationService.getAccess(1L, 100L)).thenReturn(Optional.of(access));
        when(publicationService.loadPublication(eq(100L), any()))
                .thenReturn(com.genealogy.server.types.PayloadJson.convert(Map.of(
                        "id", 100L, "revision", 5L, "publication", Map.of(), "settings", Map.of()),
                        com.genealogy.server.dto.PublicationDetailResponse.class));
        when(publicationService.getPublicationRevision(100L)).thenReturn(5L);
        when(viewProjector.projectRedacted(any(), any(String.class), any())).thenAnswer(inv -> inv.getArgument(0));

        mockMvc.perform(get("/api/publications/100")
                .requestAttr("currentUsername", "testuser"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.accessRole").value("VIEWER"));
    }

    @Test
    void missingAuthenticatedUserReturns401InsteadOf500() throws Exception {
        mockMvc.perform(get("/api/publications"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value(401));
    }

    @Test
    void nullPublicationPayloadReturnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/publications")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("null"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value(400));
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"birthYear\":\"bad\"", "\"deceased\":\"yes\"", "\"name\":{}"})
    void malformedPersonFieldsKeepHttpErrorContract(String field) throws Exception {
        mockMvc.perform(put("/api/publications/100/people/p1")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedRevision\":3," + field + "}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value(400))
            .andExpect(jsonPath("$.message").value("请求参数格式无效"));
        verify(publicationService, never()).updatePerson(any(), any(), any(), any());
    }

    @Test
    void personUpdatePreservesExistingScalarStringCoercion() throws Exception {
        when(publicationService.updatePerson(eq(100L), eq(3L), eq("p1"), any()))
                .thenReturn(new PublicationService.SaveResult(4L, "[]"));
        mockMvc.perform(put("/api/publications/100/people/p1")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedRevision\":3,\"name\":123,\"note\":null}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.newRevision").value(4));
        ArgumentCaptor<UpdatePersonRequest> payload = ArgumentCaptor.forClass(UpdatePersonRequest.class);
        verify(publicationService).updatePerson(eq(100L), eq(3L), eq("p1"), payload.capture());
        assertEquals("123", payload.getValue().getName());
        assertEquals(true, payload.getValue().hasField("note"));
        assertEquals(null, payload.getValue().getNote());
        assertEquals(false, payload.getValue().hasField("birth"));
    }

    @Test
    void malformedPersonRevisionIsRejected() {
        assertEquals(3L, PublicationController.resolveExpectedRevision(Map.of("expectedRevision", "3")));
        assertEquals(null, PublicationController.resolveExpectedRevision(Map.of()));
        assertThrows(BadRequestException.class, () ->
            PublicationController.resolveExpectedRevision(Map.of("expectedRevision", "stale")));
    }

    @Test
    void invalidShareLinkTtlFallsBackToSafeDefault() {
        assertEquals(30, PublicationController.resolveExpiresInDays(null));
        assertEquals(30, PublicationController.resolveExpiresInDays(Map.of("expiresInDays", 0)));
        assertEquals(30, PublicationController.resolveExpiresInDays(Map.of("expiresInDays", 366)));
        assertEquals(365, PublicationController.resolveExpiresInDays(Map.of("expiresInDays", "365")));
    }

    @Test
    void malformedRedactionProfileReturnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/publications/100/shares")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"redactionProfile\": \"invalid\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value(400));
    }

    @Test
    void createShareLinkWithNullExpiresInDaysFallsBackToDefaultTtl() throws Exception {
        when(shareLinkService.createShareLink(eq(100L), eq(1L), eq(false), any(), eq(Duration.ofDays(30))))
            .thenReturn(Map.of("token", "plaintext-token", "id", 1L, "expiresAt", "2026-01-01T00:00:00"));

        mockMvc.perform(post("/api/publications/100/shares")
                .requestAttr("currentUsername", "testuser")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"allowExport\": false, \"expiresInDays\": null}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.code").value(200))
            .andExpect(jsonPath("$.data.token").value("plaintext-token"));
    }
}
