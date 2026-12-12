package com.genealogy.server.integration;

import com.genealogy.server.model.Photo;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.AuditLogService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** 管理员照片迁移入口：权限、参数校验、分批迁移到剩余为 0 的完整链路。 */
@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class AdminPhotoMaintenanceIntegrationTest {

    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    @Autowired private MockMvc mvc;
    @Autowired private PhotoRepository photos;
    @Autowired private UserRepository users;

    @MockBean private AuditLogService auditLogService;

    @TempDir static Path uploadRoot;

    @DynamicPropertySource
    static void storageProperties(DynamicPropertyRegistry registry) {
        registry.add("app.upload.dir", () -> uploadRoot.toString());
    }

    private String adminUsername;

    @BeforeEach
    void createAdmin() {
        User admin = new User();
        admin.setUsername("photo-admin-" + UUID.randomUUID().toString().substring(0, 8));
        admin.setPassword("unused-test-password");
        admin.setRole("ADMIN");
        adminUsername = users.saveAndFlush(admin).getUsername();
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    /** 安全过滤器在测试中被关闭，这里直接注入认证，让 @PreAuthorize 生效。 */
    private void authenticateAs(String username, String role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                username, null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }

    @Test
    void plainUserCannotInspectOrMigrateLegacyPhotos() throws Exception {
        authenticateAs("plain", "USER");

        mvc.perform(get("/api/admin/photos/legacy-status"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/photos/migrate-legacy"))
                .andExpect(status().isForbidden());

        assertThat(photos.countLegacyBlobPhotos()).isNotNegative();
        verify(auditLogService, never()).record(anyString(), eq("MIGRATE_LEGACY_PHOTOS"), anyString(),
                isNull(), isNull());
    }

    @ParameterizedTest
    @ValueSource(ints = {0, -1, 500})
    void invalidBatchSizeIsRejectedWithBadRequest(int batchSize) throws Exception {
        authenticateAs(adminUsername, "ADMIN");

        mvc.perform(post("/api/admin/photos/migrate-legacy")
                        .param("batchSize", String.valueOf(batchSize))
                        .requestAttr("currentUsername", adminUsername))
                .andExpect(status().isBadRequest());

        verify(auditLogService, never()).record(anyString(), eq("MIGRATE_LEGACY_PHOTOS"), anyString(),
                isNull(), isNull());
    }

    @Test
    void adminMigratesLegacyPhotosInBatchesUntilNoneRemain() throws Exception {
        authenticateAs(adminUsername, "ADMIN");
        List<Long> seeded = seedLegacyPhotos(5);
        long legacyBefore = photos.countLegacyBlobPhotos();
        assertThat(legacyBefore).isGreaterThanOrEqualTo(5L);

        mvc.perform(get("/api/admin/photos/legacy-status")
                        .requestAttr("currentUsername", adminUsername))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data.legacyBlobCount").value((int) legacyBefore))
                .andExpect(jsonPath("$.data.externalStorageCount").isNumber());

        long remaining = legacyBefore;
        int guard = 0;
        while (remaining > 0 && guard++ < 500) {
            long migratedThisCall = Math.min(2L, remaining);
            long expectedRemaining = remaining - migratedThisCall;
            mvc.perform(post("/api/admin/photos/migrate-legacy")
                            .param("batchSize", "2")
                            .requestAttr("currentUsername", adminUsername))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.code").value(200))
                    .andExpect(jsonPath("$.data.migrated").value((int) migratedThisCall))
                    .andExpect(jsonPath("$.data.remaining").value((int) expectedRemaining));
            remaining = expectedRemaining;
        }
        assertThat(remaining).isZero();
        assertThat(photos.countLegacyBlobPhotos()).isZero();

        for (Long id : seeded) {
            Photo migrated = photos.findById(id).orElseThrow();
            assertThat(migrated.getStorageKey()).isNotBlank();
            assertThat(migrated.getData()).isNull();
            assertThat(migrated.getSizeBytes()).isEqualTo((long) PNG.length);
            assertThat(migrated.getSha256()).hasSize(64);
        }

        verify(auditLogService, atLeastOnce())
                .record(eq(adminUsername), eq("MIGRATE_LEGACY_PHOTOS"), contains("batchSize=2"),
                        isNull(), isNull());
    }

    @Test
    void defaultBatchSizeMigratesAllRemainingBlobs() throws Exception {
        authenticateAs(adminUsername, "ADMIN");
        List<Long> seeded = seedLegacyPhotos(3);

        long legacyBefore = photos.countLegacyBlobPhotos();
        assertThat(legacyBefore).isGreaterThanOrEqualTo(3L);
        int remaining = (int) legacyBefore;
        int guard = 0;
        while (remaining > 0 && guard++ < 20) {
            int migratedThisCall = Math.min(25, remaining);
            int expectedRemaining = remaining - migratedThisCall;
            mvc.perform(post("/api/admin/photos/migrate-legacy")
                            .requestAttr("currentUsername", adminUsername))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.code").value(200))
                    .andExpect(jsonPath("$.data.migrated").value(migratedThisCall))
                    .andExpect(jsonPath("$.data.remaining").value(expectedRemaining));
            remaining = expectedRemaining;
        }
        assertThat(remaining).isZero();

        for (Long id : seeded) {
            Photo migrated = photos.findById(id).orElseThrow();
            assertThat(migrated.getStorageKey()).isNotBlank();
        }
    }

    private List<Long> seedLegacyPhotos(int count) {
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            Photo photo = new Photo();
            photo.setMimeType("image/png");
            photo.setData(PNG);
            ids.add(photos.saveAndFlush(photo).getId());
        }
        return ids;
    }
}
