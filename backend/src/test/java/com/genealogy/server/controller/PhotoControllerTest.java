package com.genealogy.server.controller;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.config.WebConfig;
import com.genealogy.server.config.WebMvcSecurityTestMocks;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationViewProjector;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import com.genealogy.server.service.PhotoService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;

import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = PhotoController.class,
            excludeAutoConfiguration = SecurityAutoConfiguration.class)
@Import({ WebConfig.class, CurrentUserResolver.class, WebMvcSecurityTestMocks.class })
@WithMockUser
@TestPropertySource(properties = "app.photo.max-file-size-bytes=1048576")
class PhotoControllerTest {

    private static byte[] validJpeg() throws Exception {
        BufferedImage image = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", output);
        return output.toByteArray();
    }

    private static byte[] oversizedJpeg() {
        byte[] data = new byte[1048577];
        data[0] = (byte) 0xFF;
        data[1] = (byte) 0xD8;
        data[2] = (byte) 0xFF;
        return data;
    }

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private PhotoRepository photoRepository;

    @MockBean
    private PhotoService photoService;

    @BeforeEach
    void configurePhotoReader() {
        when(photoService.readPhotoData(any(Photo.class)))
                .thenAnswer(invocation -> ((Photo) invocation.getArgument(0)).getData());
    }

    @MockBean
    private PersonRepository personRepository;

    @Autowired
    private UserRepository userRepository;

    @MockBean
    private PublicationAuthorizationService authorizationService;

    @MockBean
    private PublicationViewProjector viewProjector;

    private User mockUser() {
        User user = new User();
        user.setId(7L);
        user.setUsername("admin");
        user.setRole("SUPER_ADMIN");
        return user;
    }

    // --- upload ---

    @Test
    void uploadPhotoSuccess() throws Exception {
        User user = mockUser();
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        doNothing().when(authorizationService)
                .require(any(UserSubject.class), eq(10L), eq(AccessPermission.EDIT));

        Person person = new Person();
        person.setId(5L);
        person.setPersonId("p1");
        person.setPublicationId(10L);
        when(personRepository.findByPublicationIdAndPersonId(10L, "p1"))
                .thenReturn(Optional.of(person));
        when(photoRepository.findByPersonDbId(5L)).thenReturn(Optional.empty());

        Photo savedPhoto = new Photo();
        savedPhoto.setId(100L);
        savedPhoto.setPersonDbId(5L);
        savedPhoto.setMimeType("image/jpeg");
        savedPhoto.setData(validJpeg());
        when(photoService.storePhoto(any(), any(), any())).thenReturn(savedPhoto);
        when(personRepository.save(any(Person.class))).thenReturn(person);

        MockMultipartFile file = new MockMultipartFile(
                "file", "photo.jpg", "image/jpeg", validJpeg());

        mockMvc.perform(multipart("/api/photos")
                .file(file)
                .param("personId", "p1")
                .param("publicationId", "10")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("上传成功"))
                .andExpect(jsonPath("$.data.id").value(100));
    }

    @Test
    void uploadPhotoInvalidType() throws Exception {
        User user = mockUser();
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        doNothing().when(authorizationService)
                .require(any(UserSubject.class), eq(10L), eq(AccessPermission.EDIT));

        MockMultipartFile file = new MockMultipartFile(
                "file", "photo.bmp", "image/bmp", validJpeg());

        mockMvc.perform(multipart("/api/photos")
                .file(file)
                .param("personId", "p1")
                .param("publicationId", "10")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(500))
                .andExpect(jsonPath("$.message").value("仅支持 JPG、PNG、GIF、WebP 格式的图片"));

        verify(personRepository, never()).findByPublicationIdAndPersonId(any(), any());
    }

    @Test
    void uploadPhotoTooLarge() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "photo.jpg", "image/jpeg", oversizedJpeg());

        mockMvc.perform(multipart("/api/photos")
                .file(file)
                .param("personId", "p1")
                .param("publicationId", "10")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(500))
                .andExpect(jsonPath("$.message").value(
                        org.hamcrest.Matchers.containsString("图片大小不能超过")));

        verify(userRepository, never()).findByUsername(any());
        verify(personRepository, never()).findByPublicationIdAndPersonId(any(), any());
    }

    @Test
    void uploadPhotoPersonNotFound() throws Exception {
        User user = mockUser();
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        doNothing().when(authorizationService)
                .require(any(UserSubject.class), eq(10L), eq(AccessPermission.EDIT));

        when(personRepository.findByPublicationIdAndPersonId(10L, "p_nonexistent"))
                .thenReturn(Optional.empty());

        MockMultipartFile file = new MockMultipartFile(
                "file", "photo.jpg", "image/jpeg", validJpeg());

        mockMvc.perform(multipart("/api/photos")
                .file(file)
                .param("personId", "p_nonexistent")
                .param("publicationId", "10")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isNotFound());
    }

    // --- get ---

    @Test
    void getPhotoReturnsBytes() throws Exception {
        Photo photo = new Photo();
        photo.setId(1L);
        photo.setPersonDbId(10L);
        photo.setMimeType("image/png");
        photo.setData(new byte[]{10, 20, 30});

        Person person = new Person();
        person.setId(10L);
        person.setPublicationId(99L);

        User user = mockUser();
        when(photoRepository.findById(1L)).thenReturn(Optional.of(photo));
        when(personRepository.findById(10L)).thenReturn(Optional.of(person));
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        doNothing().when(authorizationService)
                .require(any(UserSubject.class), eq(99L), eq(AccessPermission.READ_FULL));

        mockMvc.perform(get("/api/photos/1")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(content().bytes(new byte[]{10, 20, 30}));
    }

    @Test
    void getPhotoNotFound() throws Exception {
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(mockUser()));
        when(photoRepository.findById(999L)).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/photos/999")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isNotFound());
    }

    @Test
    void getPhotoPersonNotFound() throws Exception {
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(mockUser()));
        Photo photo = new Photo();
        photo.setId(1L);
        photo.setPersonDbId(10L);

        when(photoRepository.findById(1L)).thenReturn(Optional.of(photo));
        when(personRepository.findById(10L)).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/photos/1")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isNotFound());
    }

    // --- delete ---

    @Test
    void deletePhotoSuccess() throws Exception {
        Photo photo = new Photo();
        photo.setId(1L);
        photo.setPersonDbId(10L);

        Person person = new Person();
        person.setId(10L);
        person.setPublicationId(99L);
        person.setPhotoId(1L);

        User user = mockUser();
        when(photoRepository.findById(1L)).thenReturn(Optional.of(photo));
        when(personRepository.findById(10L)).thenReturn(Optional.of(person));
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        doNothing().when(authorizationService)
                .require(any(UserSubject.class), eq(99L), eq(AccessPermission.EDIT));

        mockMvc.perform(delete("/api/photos/1")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("删除成功"));

        verify(personRepository).save(person);
        verify(photoService).deletePhoto(photo);
    }

    @Test
    void deletePhotoNotAssociatedWithPerson() throws Exception {
        Photo photo = new Photo();
        photo.setId(1L);
        photo.setPersonDbId(10L);

        // person's photoId is different — photo is orphaned
        Person person = new Person();
        person.setId(10L);
        person.setPublicationId(99L);
        person.setPhotoId(2L);

        User user = mockUser();
        when(photoRepository.findById(1L)).thenReturn(Optional.of(photo));
        when(personRepository.findById(10L)).thenReturn(Optional.of(person));
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(user));
        doNothing().when(authorizationService)
                .require(any(UserSubject.class), eq(99L), eq(AccessPermission.EDIT));

        mockMvc.perform(delete("/api/photos/1")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200));

        // Person should NOT be saved since photoId != this photo
        verify(personRepository, never()).save(any());
        verify(photoService).deletePhoto(photo);
    }

    @Test
    void deletePhotoNotFound() throws Exception {
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(mockUser()));
        when(photoRepository.findById(999L)).thenReturn(Optional.empty());

        mockMvc.perform(delete("/api/photos/999")
                .requestAttr("currentUsername", "admin"))
                .andExpect(status().isNotFound());
    }

    @Test
    void uploadPhotoWithUnknownUserReturns401() throws Exception {
        when(userRepository.findByUsername("unknown")).thenReturn(Optional.empty());

        MockMultipartFile file = new MockMultipartFile(
                "file", "photo.jpg", "image/jpeg", validJpeg());

        mockMvc.perform(multipart("/api/photos")
                .file(file)
                .param("personId", "p1")
                .param("publicationId", "10")
                .requestAttr("currentUsername", "unknown"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(401))
                .andExpect(jsonPath("$.message").value("登录状态已失效，请重新登录"));
    }
}
