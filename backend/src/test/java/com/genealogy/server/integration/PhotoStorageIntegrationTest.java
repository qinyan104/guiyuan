package com.genealogy.server.integration;

import com.genealogy.server.dto.UpdatePersonRequest;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.PhotoService;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.service.ShareLinkService;
import com.genealogy.server.service.UserService;
import com.genealogy.server.storage.BinaryStorage;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class PhotoStorageIntegrationTest {
    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");

    @TempDir static Path uploadRoot;

    @DynamicPropertySource
    static void storageProperties(DynamicPropertyRegistry registry) {
        registry.add("app.upload.dir", () -> uploadRoot.toString());
    }

    @Autowired PhotoService photoService;
    @Autowired PhotoRepository photoRepository;
    @Autowired PersonRepository personRepository;
    @Autowired PublicationRepository publicationRepository;
    @Autowired PublicationAccessRepository accessRepository;
    @Autowired UserRepository userRepository;
    @Autowired PublicationService publicationService;
    @Autowired ShareLinkService shareLinkService;
    @Autowired UserService userService;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired MockMvc mvc;
    @SpyBean BinaryStorage storage;

    private User owner;
    private Publication publication;
    private Person person;
    private TransactionTemplate transaction;

    @BeforeEach
    void createOwnerAndPerson() {
        transaction = new TransactionTemplate(transactionManager);
        owner = new User();
        owner.setUsername("photos_" + UUID.randomUUID());
        owner.setPassword("unused-test-hash");
        owner.setRole("USER");
        owner = userRepository.saveAndFlush(owner);
        publication = new Publication();
        publication.setUserId(owner.getId());
        publication.setTitle("照片存储测试");
        publication = publicationRepository.saveAndFlush(publication);
        PublicationAccess access = new PublicationAccess();
        access.setPublicationId(publication.getId());
        access.setUserId(owner.getId());
        access.setRole("OWNER");
        accessRepository.saveAndFlush(access);
        person = createPerson("p1");
    }

    @AfterEach
    void cleanMetadataAndFiles() {
        if (publicationRepository.existsById(publication.getId())) {
            publicationService.deletePublication(publication.getId());
        }
        if (userRepository.existsById(owner.getId())) userRepository.deleteById(owner.getId());
    }

    @Test
    void uploadStoresMetadataOnlyAndPreservesPrivateAndShareUrls() throws Exception {
        mvc.perform(multipart("/api/photos")
                        .file(new MockMultipartFile("file", "photo.png", "image/png", PNG))
                        .param("personId", person.getPersonId())
                        .param("publicationId", publication.getId().toString())
                        .requestAttr("currentUsername", owner.getUsername()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value(200));

        Photo photo = photoRepository.findByPersonDbId(person.getId()).orElseThrow();
        assertThat(photo.getData()).isNull();
        assertThat(photo.getStorageKey()).startsWith("photos/");
        assertThat(photo.getSizeBytes()).isEqualTo(PNG.length);
        assertThat(photo.getSha256()).isEqualTo(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(PNG)));
        assertThat(storage.get(photo.getStorageKey())).isEqualTo(PNG);
        mvc.perform(get("/api/photos/" + photo.getId()).requestAttr("currentUsername", owner.getUsername()))
                .andExpect(status().isOk()).andExpect(content().bytes(PNG))
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(header().string("ETag", "\"" + photo.getId() + "\""))
                .andExpect(header().string("Cache-Control", "max-age=3600, private"));

        String token = (String) shareLinkService.createShareLink(publication.getId(), owner.getId(), true,
                Map.of("photo", "NONE"), Duration.ofHours(1)).get("token");
        mvc.perform(get("/api/shares/" + token + "/photos/" + photo.getId()))
                .andExpect(status().isOk()).andExpect(content().bytes(PNG))
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(header().string("ETag", "\"" + photo.getId() + "\""));
    }

    @Test
    void legacyBlobsRemainReadableAndStoredKeysTakePriority() throws Exception {
        Photo legacy = legacyPhoto(PNG);
        assertThat(photoService.readPhotoData(legacy)).isEqualTo(PNG);
        mvc.perform(get("/api/photos/" + legacy.getId()).requestAttr("currentUsername", owner.getUsername()))
                .andExpect(status().isOk()).andExpect(content().bytes(PNG));

        Photo external = photoService.storePhoto(person.getId(), "image/png", PNG);
        external.setData(new byte[]{9, 9, 9});
        external = photoRepository.saveAndFlush(external);
        assertThat(photoService.readPhotoData(external)).isEqualTo(PNG);
    }

    @Test
    void personDeletionKeepsFileUntilCommitThenCleansIt() throws IOException {
        Photo photo = photoService.storePhoto(person.getId(), "image/png", PNG);
        transaction.executeWithoutResult(status -> {
            photoService.deletePhotosForPersons(List.of(person.getId()));
            personRepository.deleteById(person.getId());
            assertFileExists(photo.getStorageKey());
        });
        assertThat(storage.exists(photo.getStorageKey())).isFalse();
        assertThat(photoRepository.findById(photo.getId())).isEmpty();
        assertThat(personRepository.findById(person.getId())).isEmpty();
    }

    @Test
    void rolledBackDeletionPreservesOriginalRowAndFile() throws IOException {
        Photo photo = photoService.storePhoto(person.getId(), "image/png", PNG);
        transaction.executeWithoutResult(status -> {
            photoService.deletePhotosForPersons(List.of(person.getId()));
            assertFileExists(photo.getStorageKey());
            status.setRollbackOnly();
        });
        assertThat(storage.get(photo.getStorageKey())).isEqualTo(PNG);
        assertThat(photoRepository.findById(photo.getId())).isPresent();
    }

    @Test
    void commitFailureRemovesNewObjectAndPreservesPreviousPhoto() throws IOException {
        Photo previous = photoService.storePhoto(person.getId(), "image/png", PNG);
        AtomicReference<Photo> created = new AtomicReference<>();
        assertThatThrownBy(() -> transaction.executeWithoutResult(status -> {
            created.set(photoService.storePhoto(person.getId(), "image/png", PNG));
            photoService.deletePhoto(previous);
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void beforeCommit(boolean readOnly) {
                    throw new IllegalStateException("forced commit failure");
                }
            });
        })).isInstanceOf(IllegalStateException.class).hasMessage("forced commit failure");
        assertThat(storage.exists(created.get().getStorageKey())).isFalse();
        assertThat(photoRepository.findById(created.get().getId())).isEmpty();
        assertThat(storage.get(previous.getStorageKey())).isEqualTo(PNG);
        assertThat(photoRepository.findById(previous.getId())).isPresent();
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void copiesHaveIndependentObjectsForEitherSourceFormat(boolean externalSource) throws IOException {
        Photo source = externalSource ? photoService.storePhoto(person.getId(), "image/png", PNG) : legacyPhoto(PNG);
        Person second = createPerson("p2");
        Person third = createPerson("p3");
        Photo firstCopy = photoService.clonePhotoForPerson(source.getId(), second.getId());
        Photo secondCopy = photoService.clonePhotoForPerson(source.getId(), third.getId());
        assertThat(firstCopy.getData()).isNull();
        assertThat(secondCopy.getData()).isNull();
        assertThat(firstCopy.getStorageKey()).isNotEqualTo(secondCopy.getStorageKey()).isNotEqualTo(source.getStorageKey());
        photoService.deletePhoto(firstCopy);
        assertThat(storage.exists(firstCopy.getStorageKey())).isFalse();
        assertThat(photoService.readPhotoData(secondCopy)).isEqualTo(PNG);
        assertThat(photoService.readPhotoData(source)).isEqualTo(PNG);
        photoService.deletePhoto(source);
        assertThat(photoService.readPhotoData(secondCopy)).isEqualTo(PNG);
    }

    @Test
    void deletingStaleEntityAfterMigrationStillCleansCurrentStorageObject() throws IOException {
        Photo staleLegacy = legacyPhoto(PNG);
        assertThat(photoService.migrateLegacyBlobPhotos(1)).isEqualTo(1);
        Photo migrated = photoRepository.findById(staleLegacy.getId()).orElseThrow();
        assertThat(staleLegacy.getStorageKey()).isNull();
        assertThat(migrated.getStorageKey()).isNotBlank();
        photoService.deletePhoto(staleLegacy);
        assertThat(storage.exists(migrated.getStorageKey())).isFalse();
        assertThat(photoRepository.findById(staleLegacy.getId())).isEmpty();
    }

    @Test
    void cleanupCannotDeleteAnotherPersonsPhoto() throws IOException {
        Photo photo = photoService.storePhoto(person.getId(), "image/png", PNG);
        Person other = createPerson("other");
        photoService.deletePhotoForPerson(photo.getId(), other.getId());
        assertThat(photoRepository.findById(photo.getId())).isPresent();
        assertThat(storage.get(photo.getStorageKey())).isEqualTo(PNG);
    }

    @Test
    void explicitAvatarClearCleansPreviousObjectAfterSuccessfulPersonUpdate() throws IOException {
        Photo photo = photoService.storePhoto(person.getId(), "image/png", PNG);
        person.setPhotoId(photo.getId());
        personRepository.saveAndFlush(person);
        UpdatePersonRequest request = new UpdatePersonRequest();
        request.setAvatarUrl(null);
        publicationService.updatePerson(publication.getId(), publication.getRevision(), person.getPersonId(), request);
        assertThat(personRepository.findById(person.getId()).orElseThrow().getPhotoId()).isNull();
        assertThat(photoRepository.findById(photo.getId())).isEmpty();
        assertThat(storage.exists(photo.getStorageKey())).isFalse();
    }

    @Test
    void deletingOwnerCleansTheirPhotosBeforeUserCascade() throws IOException {
        Photo photo = photoService.storePhoto(person.getId(), "image/png", PNG);
        userService.deleteUser(owner.getId());
        assertThat(photoRepository.findById(photo.getId())).isEmpty();
        assertThat(storage.exists(photo.getStorageKey())).isFalse();
    }

    @Test
    void migrationIsBoundedVerifiesMetadataAndIsIdempotent() {
        Photo first = legacyPhoto(new byte[]{1, 2, 3});
        Photo second = legacyPhoto(new byte[]{4, 5, 6});
        Photo third = legacyPhoto(new byte[]{7, 8, 9});
        Photo alreadyExternal = photoService.storePhoto(person.getId(), "image/png", PNG);
        clearInvocations(storage);
        assertThat(photoService.migrateLegacyBlobPhotos(2)).isEqualTo(2);
        Photo migrated = photoRepository.findById(first.getId()).orElseThrow();
        String firstKey = migrated.getStorageKey();
        assertThat(migrated.getData()).isNull();
        assertThat(migrated.getPersonDbId()).isEqualTo(person.getId());
        assertThat(migrated.getMimeType()).isEqualTo("image/png");
        assertThat(migrated.getSizeBytes()).isEqualTo(3L);
        assertThat(migrated.getSha256()).isEqualTo("039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81");
        assertThat(photoService.readPhotoData(migrated)).containsExactly(1, 2, 3);
        assertThat(photoRepository.findById(second.getId()).orElseThrow().getData()).isNull();
        assertThat(photoRepository.findById(third.getId()).orElseThrow().getStorageKey()).isNull();
        assertThat(photoService.migrateLegacyBlobPhotos(2)).isEqualTo(1);
        assertThat(photoService.migrateLegacyBlobPhotos(2)).isZero();
        assertThat(photoRepository.findById(first.getId()).orElseThrow().getStorageKey()).isEqualTo(firstKey);
        assertThat(photoRepository.findById(alreadyExternal.getId()).orElseThrow().getStorageKey())
                .isEqualTo(alreadyExternal.getStorageKey());
        try {
            verify(storage, times(3)).put(anyString(), any(byte[].class));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        assertThatThrownBy(() -> photoService.migrateLegacyBlobPhotos(0)).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"truncated", "same-length"})
    void migrationRetainsBlobAndCleansObjectIfReadbackIsCorrupted(String corruption) throws IOException {
        Photo legacy = legacyPhoto(new byte[]{1, 2, 3});
        AtomicReference<String> writtenKey = new AtomicReference<>();
        doAnswer(invocation -> {
            writtenKey.set(invocation.getArgument(0));
            byte[] bytes = (byte[]) invocation.callRealMethod();
            if ("truncated".equals(corruption)) return Arrays.copyOf(bytes, bytes.length - 1);
            bytes[0] ^= 1;
            return bytes;
        }).when(storage).get(anyString());
        assertThatThrownBy(() -> photoService.migrateLegacyBlobPhotos(1)).isInstanceOf(UncheckedIOException.class)
                .hasRootCauseMessage("照片迁移校验失败，保留原始 BLOB");
        Photo retained = photoRepository.findById(legacy.getId()).orElseThrow();
        assertThat(retained.getData()).containsExactly(1, 2, 3);
        assertThat(retained.getStorageKey()).isNull();
        assertThat(retained.getSha256()).isNull();
        assertThat(storage.exists(writtenKey.get())).isFalse();
    }

    @Test
    void migrationRetainsBlobWhenStorageWriteFails() throws IOException {
        Photo legacy = legacyPhoto(PNG);
        doThrow(new IOException("storage unavailable")).when(storage).put(anyString(), any(byte[].class));
        assertThatThrownBy(() -> photoService.migrateLegacyBlobPhotos(1)).isInstanceOf(UncheckedIOException.class);
        Photo retained = photoRepository.findById(legacy.getId()).orElseThrow();
        assertThat(retained.getData()).isEqualTo(PNG);
        assertThat(retained.getStorageKey()).isNull();
    }

    private Person createPerson(String id) {
        Person value = new Person();
        value.setPublicationId(publication.getId());
        value.setPersonId(id);
        value.setName("人物 " + id);
        value.setGender("unknown");
        return personRepository.saveAndFlush(value);
    }

    private Photo legacyPhoto(byte[] content) {
        Photo photo = new Photo();
        photo.setPersonDbId(person.getId());
        photo.setMimeType("image/png");
        photo.setData(content);
        return photoRepository.saveAndFlush(photo);
    }

    private void assertFileExists(String key) {
        try {
            assertThat(storage.exists(key)).isTrue();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
