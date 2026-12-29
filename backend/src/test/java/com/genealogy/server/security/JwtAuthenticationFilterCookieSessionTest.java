package com.genealogy.server.security;

import com.genealogy.server.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class JwtAuthenticationFilterCookieSessionTest {

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void doesNotAuthenticateRegularRequestFromRefreshCookieWhenBearerTokenIsMissing() throws Exception {
        JwtService jwtService = mock(JwtService.class);
        UserRepository userRepository = mock(UserRepository.class);
        FilterChain filterChain = mock(FilterChain.class);

        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwtService, userRepository);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/publications");
        request.setCookies(new Cookie("refresh_token", "refresh-123"));

        filter.doFilter(request, new MockHttpServletResponse(), filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(userRepository, never()).findById(7L);
        verify(filterChain).doFilter(any(HttpServletRequest.class), any(HttpServletResponse.class));
    }

    @Test
    void rejectsTokensWithoutTokenVersionClaim() throws Exception {
        JwtService jwtService = mock(JwtService.class);
        UserRepository userRepository = mock(UserRepository.class);
        FilterChain filterChain = mock(FilterChain.class);

        com.genealogy.server.model.User user = new com.genealogy.server.model.User();
        user.setId(7L);
        user.setUsername("alice");
        user.setRole("USER");
        user.setTokenVersion(0);

        when(jwtService.isTokenValid("legacy-access")).thenReturn(true);
        when(jwtService.extractUsername("legacy-access")).thenReturn("alice");
        when(jwtService.extractTokenVersion("legacy-access")).thenReturn(null);
        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(user));

        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwtService, userRepository);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/publications/1");
        request.addHeader("Authorization", "Bearer legacy-access");

        filter.doFilter(request, new MockHttpServletResponse(), filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(filterChain).doFilter(any(HttpServletRequest.class), any(HttpServletResponse.class));
    }

    @Test
    void rejectsTokensWhoseTokenVersionDoesNotMatchUser() throws Exception {
        JwtService jwtService = mock(JwtService.class);
        UserRepository userRepository = mock(UserRepository.class);
        FilterChain filterChain = mock(FilterChain.class);

        com.genealogy.server.model.User user = new com.genealogy.server.model.User();
        user.setId(7L);
        user.setUsername("alice");
        user.setRole("USER");
        user.setTokenVersion(2);

        when(jwtService.isTokenValid("stale-access")).thenReturn(true);
        when(jwtService.extractUsername("stale-access")).thenReturn("alice");
        when(jwtService.extractTokenVersion("stale-access")).thenReturn(1);
        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(user));

        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwtService, userRepository);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/publications/1");
        request.addHeader("Authorization", "Bearer stale-access");

        filter.doFilter(request, new MockHttpServletResponse(), filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    void usesCurrentDatabaseRoleInsteadOfStaleJwtRole() throws Exception {
        JwtService jwtService = mock(JwtService.class);
        UserRepository userRepository = mock(UserRepository.class);
        FilterChain filterChain = mock(FilterChain.class);

        com.genealogy.server.model.User user = new com.genealogy.server.model.User();
        user.setId(7L);
        user.setUsername("alice");
        user.setRole("USER");

        when(jwtService.isTokenValid("access-123")).thenReturn(true);
        when(jwtService.extractUsername("access-123")).thenReturn("alice");
        when(jwtService.extractTokenVersion("access-123")).thenReturn(0);
        when(jwtService.extractUserId("access-123")).thenReturn(7L);
        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(user));

        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwtService, userRepository);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/admin/users");
        request.addHeader("Authorization", "Bearer access-123");

        filter.doFilter(request, new MockHttpServletResponse(), filterChain);

        assertThat(SecurityContextHolder.getContext().getAuthentication().getAuthorities())
                .anySatisfy(authority -> assertThat(authority.getAuthority()).isEqualTo("ROLE_USER"));
        verify(jwtService, never()).extractRole("access-123");
    }
}
