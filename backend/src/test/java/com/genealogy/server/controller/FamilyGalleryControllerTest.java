package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.model.FamilyPhoto;
import com.genealogy.server.model.FamilyPhotoTag;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.repository.FamilyPhotoRepository;
import com.genealogy.server.repository.FamilyPhotoTagRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationViewProjector;
import com.genealogy.server.storage.BinaryStorage;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.NoSuchFileException;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = FamilyGalleryController.class, excludeAutoConfiguration = SecurityAutoConfiguration.class)
@Import({WebConfig.class, CurrentUserResolver.class, WebMvcSecurityTestMocks.class})
@WithMockUser
class FamilyGalleryControllerTest {
    @Autowired private MockMvc mockMvc;
    @MockBean private FamilyPhotoRepository photoRepository;
    @MockBean private FamilyPhotoTagRepository tagRepository;
    @MockBean private PersonRepository personRepository;
    @MockBean private PublicationAuthorizationService authorizationService;
    @MockBean private BinaryStorage binaryStorage;
    @MockBean private PublicationViewProjector viewProjector;
    @MockBean private UserRepository userRepository;

    @org.junit.jupiter.api.BeforeEach
    void configureAuthenticatedUser() {
        User user = new User();
        user.setId(7L);
        user.setUsername("user");
        user.setRole("USER");
        when(userRepository.findByUsername("user")).thenReturn(Optional.of(user));
    }

    private FamilyPhoto photo() {
        FamilyPhoto photo = new FamilyPhoto();
        photo.setId(20L);
        photo.setPublicationId(10L);
        photo.setStorageKey("gallery/10/photo.jpg");
        photo.setMimeType("image/jpeg");
        return photo;
    }

    private FamilyPhotoTag tag() {
        FamilyPhotoTag tag = new FamilyPhotoTag();
        tag.setId(30L);
        tag.setPhotoId(20L);
        tag.setPersonId("p1");
        tag.setPersonName("张三");
        tag.setPosX(0.3);
        tag.setPosY(0.4);
        return tag;
    }

    private Person person(boolean deceased) {
        Person person = new Person();
        person.setPublicationId(10L);
        person.setPersonId("p1");
        person.setDeceased(deceased);
        return person;
    }

    private PublicationAccess access(String role, String profile) {
        PublicationAccess access = new PublicationAccess();
        access.setRole(role);
        access.setRedactionProfile(profile);
        return access;
    }

    @Test
    void viewerCannotListOrFetchLivingTaggedPhotoWhenPhotoRuleHidesIt() throws Exception {
        when(authorizationService.getAccess(7L, 10L)).thenReturn(Optional.of(access("VIEWER", "{\"photo\":\"LIVING\"}")));
        when(photoRepository.findByPublicationIdOrderByTakenYearDescCreatedAtDesc(10L)).thenReturn(List.of(photo()));
        when(tagRepository.findByPhotoIdInOrderByIdAsc(List.of(20L))).thenReturn(List.of(tag()));
        when(tagRepository.findByPhotoIdOrderByIdAsc(20L)).thenReturn(List.of(tag()));
        when(photoRepository.findByIdAndPublicationId(20L, 10L)).thenReturn(Optional.of(photo()));
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(person(false)));
        when(personRepository.findByPublicationIdAndPersonId(10L, "p1")).thenReturn(Optional.of(person(false)));
        when(viewProjector.canExposePhoto("{\"photo\":\"LIVING\"}", false)).thenReturn(false);

        mockMvc.perform(get("/api/publications/10/gallery").requestAttr("currentUsername", "user"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
        mockMvc.perform(get("/api/publications/10/gallery/20/image").requestAttr("currentUsername", "user"))
                .andExpect(status().isForbidden());
        verify(binaryStorage, never()).get(any());
    }

    @Test
    void viewerMasksTagNameWhileOwnerAndEditorKeepOriginalName() throws Exception {
        when(photoRepository.findByPublicationIdOrderByTakenYearDescCreatedAtDesc(10L)).thenReturn(List.of(photo()));
        when(tagRepository.findByPhotoIdInOrderByIdAsc(List.of(20L))).thenReturn(List.of(tag()));
        when(personRepository.findByPublicationId(10L)).thenReturn(List.of(person(true)));
        when(personRepository.findByPublicationIdAndPersonId(10L, "p1")).thenReturn(Optional.of(person(true)));
        when(viewProjector.canExposePhoto(any(), eq(true))).thenReturn(true);
        when(viewProjector.projectName("张三", "{\"name\":\"MASK\",\"photo\":\"NONE\"}")).thenReturn("张*");

        when(authorizationService.getAccess(7L, 10L)).thenReturn(Optional.of(access("VIEWER", "{\"name\":\"MASK\",\"photo\":\"NONE\"}")));
        mockMvc.perform(get("/api/publications/10/gallery").requestAttr("currentUsername", "user"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].tags[0].personName").value("张*"));

        when(authorizationService.getAccess(7L, 10L)).thenReturn(Optional.of(access("EDITOR", "{\"name\":\"MASK\",\"photo\":\"NONE\"}")));
        mockMvc.perform(get("/api/publications/10/gallery").requestAttr("currentUsername", "user"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].tags[0].personName").value("张三"));

        when(authorizationService.getAccess(7L, 10L)).thenReturn(Optional.of(access("OWNER", "{\"name\":\"MASK\",\"photo\":\"NONE\"}")));
        mockMvc.perform(get("/api/publications/10/gallery").requestAttr("currentUsername", "user"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].tags[0].personName").value("张三"));
    }

    @Test
    void getImageReturns404WhenDiskBinaryIsMissing() throws Exception {
        when(authorizationService.getAccess(7L, 10L)).thenReturn(Optional.empty());
        when(photoRepository.findByIdAndPublicationId(20L, 10L)).thenReturn(Optional.of(photo()));
        when(tagRepository.findByPhotoIdOrderByIdAsc(20L)).thenReturn(List.of());
        when(binaryStorage.get("gallery/10/photo.jpg")).thenThrow(new NoSuchFileException("gallery/10/photo.jpg"));

        mockMvc.perform(get("/api/publications/10/gallery/20/image").requestAttr("currentUsername", "user"))
                .andExpect(status().isNotFound());
    }

    @Test
    void addTagRejectsPersonNotInPublication() throws Exception {
        when(photoRepository.findByIdAndPublicationId(20L, 10L)).thenReturn(Optional.of(photo()));
        when(personRepository.findByPublicationIdAndPersonId(10L, "foreign-person")).thenReturn(Optional.empty());

        mockMvc.perform(post("/api/publications/10/gallery/20/tags")
                        .requestAttr("currentUsername", "user")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"personId\":\"foreign-person\",\"personName\":\"外族人\",\"posX\":0.5,\"posY\":0.5}"))
                .andExpect(status().isBadRequest());
        verify(tagRepository, never()).save(any());
    }

    @Test
    void deleteRemovesTagsAndPhoto() throws Exception {
        FamilyPhoto existing = photo();
        when(photoRepository.findByIdAndPublicationId(20L, 10L)).thenReturn(Optional.of(existing));

        mockMvc.perform(delete("/api/publications/10/gallery/20").requestAttr("currentUsername", "user"))
                .andExpect(status().isOk());
        verify(tagRepository).deleteByPhotoId(20L);
        verify(photoRepository).delete(existing);
    }
}
