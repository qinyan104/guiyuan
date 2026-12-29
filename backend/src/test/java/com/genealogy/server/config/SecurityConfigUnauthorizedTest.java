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
import org.springframework.http.MediaType;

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
        mockMvc.perform(get("/v3/api-docs").accept(MediaType.TEXT_HTML))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/swagger-ui/index.html").accept(MediaType.TEXT_HTML))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/swagger-ui.html").accept(MediaType.TEXT_HTML))
                .andExpect(status().isUnauthorized());
    }

    /**
     * 单进程部署时前端产物随 jar 分发，浏览器导航与静态资源不能要求登录，
     * 否则用户启动后看到的是 401。测试中没有静态资源，因此预期是 404 而不是 401。
     */
    @Test
    void staticRootShouldNotRequireAuthentication() throws Exception {
        mockMvc.perform(get("/").accept(MediaType.TEXT_HTML))
                .andExpect(status().isNotFound());
    }

    @Test
    void spaDeepLinkShouldNotRequireAuthentication() throws Exception {
        mockMvc.perform(get("/publication/12").accept(MediaType.TEXT_HTML))
                .andExpect(status().isNotFound());
    }

    @Test
    void staticAssetsShouldNotRequireAuthentication() throws Exception {
        mockMvc.perform(get("/assets/index-abc123.js"))
                .andExpect(status().isNotFound());
    }

    @Test
    void apiShouldStillRequireAuthenticationEvenWithHtmlAccept() throws Exception {
        mockMvc.perform(get("/api/users/search?q=test").accept(MediaType.TEXT_HTML))
                .andExpect(status().isUnauthorized());
    }
}
