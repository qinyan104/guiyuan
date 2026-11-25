package com.genealogy.server.config;

import com.genealogy.server.controller.UserController;
import com.genealogy.server.security.JwtAuthenticationFilter;
import com.genealogy.server.security.LoginRateLimitFilter;
import com.genealogy.server.service.RefreshTokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = UserController.class)
@Import({WebConfig.class, SecurityConfig.class, JwtAuthenticationFilter.class, LoginRateLimitFilter.class, WebMvcSecurityTestMocks.class})
class SecurityConfigUnauthorizedTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private RefreshTokenService refreshTokenService;

    @Test
    void protectedApiShouldReturnUnauthorizedWhenNoTokenIsPresent() throws Exception {
        mockMvc.perform(get("/api/users/search?q=test"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void protectedApiShouldReturnUnauthorizedWhenOnlyRefreshCookieIsPresent() throws Exception {
        mockMvc.perform(get("/api/users/search?q=test")
                        .cookie(new Cookie("refresh_token", "refresh-123")))
                .andExpect(status().isUnauthorized());

        verify(refreshTokenService, never()).validateRefreshToken("refresh-123");
    }

    @Test
    void apiDocsShouldRequireAuthenticationByDefault() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isUnauthorized());
    }
}
