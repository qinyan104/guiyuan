package com.genealogy.server.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.search.SearchService;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.types.PayloadJson;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Exercise real controllers, authorization, projection and persistence together. */
@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@ActiveProfiles("test")
class PublicationAccessRegressionIntegrationTest {
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private PublicationService publications;
    @Autowired private PersonRepository people;
    @Autowired private PhotoRepository photos;
    @Autowired private UserRepository users;
    @Autowired private PublicationAccessRepository accesses;
    @Autowired private SearchService search;

    private User owner;
    private User collaborator;
    private long sourceId;
    private long targetId;
    private long photoId;

    @BeforeEach
    void setUp() {
        owner = user("owner");
        collaborator = user("collaborator");
        sourceId = publications.createPublication(owner.getId(), "SharedSource", "",
                PayloadJson.convert(data("SearchableSource", null), PublicationData.class), "{}", "{}");
        targetId = publications.createPublication(collaborator.getId(), "OwnTarget", "",
                PayloadJson.convert(data("Target", null), PublicationData.class), "{}", "{}");
        Person source = people.findByPublicationIdAndPersonId(sourceId, "p1").orElseThrow();
        Photo photo = new Photo();
        photo.setPersonDbId(source.getId());
        photo.setMimeType("image/png");
        photo.setData(Base64.getDecoder().decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="));
        photoId = photos.saveAndFlush(photo).getId();
        source.setPhotoId(photoId);
        people.saveAndFlush(source);
    }

    @ParameterizedTest
    @ValueSource(strings = {"create", "replace", "patch"})
    void cannotCopyAnotherUsersPrivatePhoto(String operation) throws Exception {
        long count = photos.count();
        mvc.perform(photoWrite(operation))
                .andExpect(status().isForbidden());
        assertThat(photos.count()).isEqualTo(count);
        assertThat(people.findByPublicationIdAndPersonId(targetId, "p1").orElseThrow().getPhotoId()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"create", "replace", "patch"})
    void cannotCopyPhotoHiddenByViewerProfile(String operation) throws Exception {
        grant(sourceId, "VIEWER", "{\"photo\":\"ALL\"}");
        mvc.perform(photoWrite(operation)).andExpect(status().isForbidden());
    }

    @ParameterizedTest
    @ValueSource(strings = {"create", "replace", "patch"})
    void readableSourcePhotoCanStillBeClonedWithoutChangingOriginal(String operation) throws Exception {
        grant(sourceId, "VIEWER", "{\"photo\":\"NONE\"}");
        long count = photos.count();
        Long originalOwner = photos.findById(photoId).orElseThrow().getPersonDbId();
        mvc.perform(photoWrite(operation)).andExpect(status().isOk());
        assertThat(photos.count()).isEqualTo(count + 1);
        assertThat(photos.findById(photoId).orElseThrow().getPersonDbId()).isEqualTo(originalOwner);
    }

    @Test
    void viewerHistoryHidesOldAndNewSensitiveValuesIncludingNameChanges() throws Exception {
        grant(sourceId, "VIEWER", "{\"dates\":\"ALL\",\"note\":\"ALL\"}");
        mvc.perform(put("/api/publications/{id}/people/p1", sourceId)
                        .requestAttr("currentUsername", owner.getUsername())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("expectedRevision", publications.getPublicationRevision(sourceId),
                                "name", "RenamedSource", "note", "NEW_PRIVATE_NOTE", "birth", "2001"))))
                .andExpect(status().isOk());

        String history = mvc.perform(get("/api/publications/{id}/history", sourceId)
                        .requestAttr("currentUsername", collaborator.getUsername()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(history).doesNotContain("PRIVATE_NOTE", "2001", "1990");
        assertThat(history).doesNotContain("RenamedSource", "SearchableSource");

        String fullHistory = mvc.perform(get("/api/publications/{id}/history", sourceId)
                        .requestAttr("currentUsername", owner.getUsername()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(fullHistory).contains("NEW_PRIVATE_NOTE", "PRIVATE_NOTE", "2001");
    }

    @Test
    void owningMasterDoesNotBypassMountedBranchViewerRedaction() throws Exception {
        grant(sourceId, "VIEWER", "{\"dates\":\"ALL\",\"note\":\"ALL\",\"photo\":\"ALL\"}");
        long masterId = createMaster();

        var response = mvc.perform(get("/api/publications/{id}", masterId)
                        .requestAttr("currentUsername", collaborator.getUsername()))
                .andExpect(status().isOk()).andReturn().getResponse();
        var source = json.readTree(response.getContentAsString()).path("data").path("publication")
                .path("people").path("branch_" + sourceId + "_p1");
        assertThat(source.path("name").asText()).isEqualTo("S***************");
        assertThat(source.path("note").isNull()).isTrue();
        assertThat(source.path("birth").isNull()).isTrue();
        assertThat(source.path("avatarUrl").isNull()).isTrue();
    }

    @Test
    @SuppressWarnings("unchecked")
    void localEditsIgnorePhotoReferencesFromAnInaccessibleMountedBranch() throws Exception {
        assertLocalEditIgnoresStaleMountedPhoto(true);
    }

    @Test
    void localEditsIgnoreDeletedPhotosFromAMountedBranch() throws Exception {
        assertLocalEditIgnoresStaleMountedPhoto(false);
    }

    @SuppressWarnings("unchecked")
    private void assertLocalEditIgnoresStaleMountedPhoto(boolean revokeAccess) throws Exception {
        grant(sourceId, "VIEWER", "{\"photo\":\"NONE\"}");
        long masterId = createMaster();
        String loaded = mvc.perform(get("/api/publications/{id}", masterId)
                        .requestAttr("currentUsername", collaborator.getUsername()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var snapshot = json.readTree(loaded).path("data");
        Map<String, Object> publication = json.convertValue(snapshot.path("publication"), Map.class);
        Map<String, Object> localPeople = (Map<String, Object>) publication.get("people");
        ((Map<String, Object>) localPeople.get("mount")).put("name", "Local change");
        if (revokeAccess) {
            accesses.delete(accesses.findByPublicationIdAndUserId(sourceId, collaborator.getId()).orElseThrow());
        } else {
            mvc.perform(delete("/api/photos/{id}", photoId).requestAttr("currentUsername", owner.getUsername()))
                    .andExpect(status().isOk());
        }
        long count = photos.count();
        mvc.perform(put("/api/publications/{id}", masterId)
                        .requestAttr("currentUsername", collaborator.getUsername())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("revision", snapshot.path("revision").asLong(),
                                "publication", publication, "settings", Map.of(), "info", Map.of()))))
                .andExpect(status().isOk());
        assertThat(photos.count()).isEqualTo(count);
        assertThat(people.findByPublicationIdAndPersonId(masterId, "mount").orElseThrow().getName())
                .isEqualTo("Local change");
    }

    @Test
    void mountedBranchEditorStillSeesFullData() throws Exception {
        grant(sourceId, "EDITOR", null);
        String response = mvc.perform(get("/api/publications/{id}", createMaster())
                        .requestAttr("currentUsername", collaborator.getUsername()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(response).contains("PRIVATE_NOTE", "1990", "/api/photos/" + photoId);
    }

    @Test
    void cannotReadMountedBranchWithoutSourceAccess() throws Exception {
        String response = mvc.perform(get("/api/publications/{id}", createMaster())
                        .requestAttr("currentUsername", collaborator.getUsername()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(response).doesNotContain("PRIVATE_NOTE", "SearchableSource");
    }

    @ParameterizedTest
    @ValueSource(strings = {"VIEWER", "EDITOR"})
    void globalSearchIncludesSharedPublicationsAndPeople(String role) {
        grant(sourceId, role, null);
        assertThat(search.search("SharedSource", collaborator.getUsername()).getPublications())
                .extracting(hit -> hit.getId()).contains(sourceId);
        if ("VIEWER".equals(role)) {
            assertThat(search.search("SearchableSource", collaborator.getUsername()).getPersons()).isEmpty();
        } else {
            assertThat(search.search("SearchableSource", collaborator.getUsername()).getPersons())
                    .extracting(hit -> hit.getPublicationId()).contains(sourceId);
        }
    }

    @Test
    void globalSearchExcludesInaccessiblePublications() {
        assertThat(search.search("SharedSource", collaborator.getUsername()).getPublications()).isEmpty();
        assertThat(search.search("SearchableSource", collaborator.getUsername()).getPersons()).isEmpty();
    }

    private MockHttpServletRequestBuilder photoWrite(String operation) throws Exception {
        String url = "/api/photos/" + photoId;
        MockHttpServletRequestBuilder request;
        Map<String, Object> body;
        if ("patch".equals(operation)) {
            request = put("/api/publications/{id}/people/p1", targetId);
            body = Map.of("expectedRevision", publications.getPublicationRevision(targetId), "avatarUrl", url);
        } else {
            request = "create".equals(operation) ? post("/api/publications")
                    : put("/api/publications/{id}", targetId);
            body = Map.of("title", "Photo copy", "revision", publications.getPublicationRevision(targetId),
                    "publication", data("Copy", url), "settings", Map.of(), "info", Map.of());
        }
        return request.requestAttr("currentUsername", collaborator.getUsername())
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
    }

    private long createMaster() {
        Person source = people.findByPublicationIdAndPersonId(sourceId, "p1").orElseThrow();
        Map<String, Object> mount = Map.of("id", "mount", "name", "Mount", "isMountPoint", true,
                "mountPointTarget", Map.of("publicationId", sourceId, "rootPersonId", source.getId()));
        return publications.createPublication(collaborator.getId(), "Master", "",
                PayloadJson.convert(Map.of("focusFamilyId", "", "people", Map.of("mount", mount), "families", Map.of()),
                        PublicationData.class), "{}", "{}");
    }

    private void grant(long publicationId, String role, String profile) {
        PublicationAccess access = new PublicationAccess();
        access.setPublicationId(publicationId);
        access.setUserId(collaborator.getId());
        access.setRole(role);
        access.setCreatedBy(owner.getId());
        access.setRedactionProfile(profile);
        accesses.saveAndFlush(access);
    }

    private User user(String prefix) {
        User user = new User();
        user.setUsername(prefix + UUID.randomUUID().toString().substring(0, 8));
        user.setPassword("unused-test-password");
        return users.saveAndFlush(user);
    }

    private Map<String, Object> data(String name, String avatar) {
        Map<String, Object> person = new LinkedHashMap<>();
        person.put("id", "p1");
        person.put("name", name);
        person.put("gender", "male");
        person.put("deceased", false);
        person.put("birth", "1990");
        person.put("note", "PRIVATE_NOTE");
        if (avatar != null) person.put("avatarUrl", avatar);
        return Map.of("focusFamilyId", "", "people", Map.of("p1", person), "families", Map.of());
    }
}
