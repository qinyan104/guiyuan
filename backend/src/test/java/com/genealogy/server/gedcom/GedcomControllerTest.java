package com.genealogy.server.gedcom;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.service.AuditLogService;
import com.genealogy.server.service.PublicationAuthorizationService;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GedcomControllerTest {

    private GedcomImportService importService;
    private GedcomExportService exportService;
    private CurrentUserResolver currentUserResolver;
    private PublicationAuthorizationService authorizationService;
    private AuditLogService auditLogService;
    private GedcomController controller;
    private UserSubject subject;

    @BeforeEach
    void setUp() {
        importService = mock(GedcomImportService.class);
        exportService = mock(GedcomExportService.class);
        currentUserResolver = mock(CurrentUserResolver.class);
        authorizationService = mock(PublicationAuthorizationService.class);
        auditLogService = mock(AuditLogService.class);
        controller = new GedcomController(importService, exportService, currentUserResolver, authorizationService, auditLogService);
        subject = new UserSubject(1L, "USER", "tester");
        when(currentUserResolver.requireSubject(any(HttpServletRequest.class))).thenReturn(subject);
    }

    @Test
    void importRejectsOversizedFile() throws IOException {
        MultipartFile oversized = mock(MultipartFile.class);
        when(oversized.isEmpty()).thenReturn(false);
        when(oversized.getSize()).thenReturn(GedcomController.MAX_GEDCOM_BYTES + 1);
        when(oversized.getOriginalFilename()).thenReturn("huge.ged");

        ApiResponse<Map<String, Object>> response = controller.importGedcom(oversized, new MockHttpServletRequest());

        assertThat(response.getCode()).isEqualTo(413);
        verify(importService, never()).importAsNewPublication(any(), any());
    }

    @Test
    void mergeRejectsNonGedExtensionAndOversizedFile() throws IOException {
        MockMultipartFile wrongExt = new MockMultipartFile("file", "notes.txt", "text/plain", "0 HEAD".getBytes(StandardCharsets.UTF_8));
        ApiResponse<Map<String, Object>> extResponse = controller.mergeGedcom(7L, wrongExt, new MockHttpServletRequest());
        assertThat(extResponse.getCode()).isEqualTo(400);

        MultipartFile oversized = mock(MultipartFile.class);
        when(oversized.isEmpty()).thenReturn(false);
        when(oversized.getSize()).thenReturn(GedcomController.MAX_GEDCOM_BYTES + 1);
        when(oversized.getOriginalFilename()).thenReturn("huge.ged");
        ApiResponse<Map<String, Object>> sizeResponse = controller.mergeGedcom(7L, oversized, new MockHttpServletRequest());
        assertThat(sizeResponse.getCode()).isEqualTo(413);

        verify(authorizationService, org.mockito.Mockito.times(2)).require(subject, 7L, AccessPermission.EDIT);
        verify(importService, never()).mergeIntoPublication(any(), any());
    }

    @Test
    void importAcceptsValidGedcomAndClosesStream() throws IOException {
        byte[] content = "0 HEAD\n0 TRLR\n".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile valid = new MockMultipartFile("file", "family.ged", "text/plain", new ByteArrayInputStream(content));
        when(importService.importAsNewPublication(any(), eq(1L)))
                .thenReturn(new GedcomImportService.ImportResult(42L, 3, 1, List.of()));

        ApiResponse<Map<String, Object>> response = controller.importGedcom(valid, new MockHttpServletRequest());

        assertThat(response.getCode()).isEqualTo(200);
        assertThat(response.getData()).containsEntry("pubId", 42L).containsEntry("personCount", 3);
        verify(auditLogService).record(eq("tester"), eq("GEDCOM_IMPORT"), org.mockito.ArgumentMatchers.anyString(), eq(42L));
    }

    @Test
    void importRejectsEmptyFileAndAcceptsExactSizeBoundary() throws IOException {
        MockMultipartFile empty = new MockMultipartFile("file", "empty.ged", "text/plain", new byte[0]);
        ApiResponse<Map<String, Object>> emptyRes = controller.importGedcom(empty, new MockHttpServletRequest());
        assertThat(emptyRes.getCode()).isEqualTo(400);

        MultipartFile exactLimit = mock(MultipartFile.class);
        when(exactLimit.isEmpty()).thenReturn(false);
        when(exactLimit.getSize()).thenReturn(GedcomController.MAX_GEDCOM_BYTES);
        when(exactLimit.getOriginalFilename()).thenReturn("exact.ged");
        when(exactLimit.getInputStream()).thenReturn(new ByteArrayInputStream("0 HEAD\n".getBytes(StandardCharsets.UTF_8)));
        when(importService.importAsNewPublication(any(), eq(1L)))
                .thenReturn(new GedcomImportService.ImportResult(43L, 1, 0, List.of()));

        ApiResponse<Map<String, Object>> okRes = controller.importGedcom(exactLimit, new MockHttpServletRequest());
        assertThat(okRes.getCode()).isEqualTo(200);
    }

    @Test
    void mergeAndExportRecordAuditAndHeaders() throws IOException {
        MockMultipartFile valid = new MockMultipartFile("file", "branch.ged", "text/plain", "0 HEAD\n0 TRLR\n".getBytes(StandardCharsets.UTF_8));
        when(importService.mergeIntoPublication(any(), eq(9L)))
                .thenReturn(new GedcomImportService.ImportResult(9L, 2, 1, List.of()));

        ApiResponse<Map<String, Object>> mergeRes = controller.mergeGedcom(9L, valid, new MockHttpServletRequest());
        assertThat(mergeRes.getCode()).isEqualTo(200);
        assertThat(mergeRes.getData()).containsEntry("newPersons", 2).containsEntry("newFamilies", 1);
        verify(auditLogService).record(eq("tester"), eq("GEDCOM_MERGE"), org.mockito.ArgumentMatchers.anyString(), eq(9L));

        org.springframework.mock.web.MockHttpServletResponse httpRes = new org.springframework.mock.web.MockHttpServletResponse();
        controller.exportGedcom(9L, new MockHttpServletRequest(), httpRes);
        assertThat(httpRes.getContentType()).isEqualTo("text/plain; charset=UTF-8");
        assertThat(httpRes.getHeader("Content-Disposition")).contains("family-9.ged");
        verify(authorizationService).require(subject, 9L, AccessPermission.EXPORT_FULL);
        verify(exportService).export(eq(9L), any());
        verify(auditLogService).record(eq("tester"), eq("GEDCOM_EXPORT"), org.mockito.ArgumentMatchers.anyString(), eq(9L));
    }
}
