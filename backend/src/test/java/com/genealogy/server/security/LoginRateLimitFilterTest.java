package com.genealogy.server.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class LoginRateLimitFilterTest {

    private static final int IP_LIMIT = 10;
    private static final int REGISTRATION_LIMIT = 3;
    private static final String LOGIN_PATH = "/api/auth/login";
    private static final String REGISTRATION_PATH = "/api/auth/register";

    private final ObjectMapper objectMapper = new ObjectMapper();
    private LoginRateLimitFilter filter;

    @BeforeEach
    void setUp() {
        filter = new LoginRateLimitFilter(objectMapper);
    }

    @Test
    void nonLoginRequest_passesThrough() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/publications");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void registrationPost_countsSuccessfulRequestsAndReturnsRetryAfterAtLimit() throws Exception {
        for (int i = 0; i < REGISTRATION_LIMIT; i++) {
            MockHttpServletResponse allowed = attemptRegistration("192.168.1.20");
            assertThat(allowed.getStatus()).isEqualTo(200);
        }

        MockHttpServletResponse blocked = attemptRegistration("192.168.1.20");
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getHeader("Retry-After")).isNotBlank();
        assertThat(blocked.getContentAsString()).contains("注册请求过于频繁");
    }

    @Test
    void registrationAndLoginUseSeparateBuckets() throws Exception {
        for (int i = 0; i < REGISTRATION_LIMIT; i++) {
            attemptRegistration("192.168.1.21");
        }

        assertThat(createLoginResponse("192.168.1.21").getStatus()).isEqualTo(200);
    }

    @Test
    void registrationUsesTrustedProxyClientIp() throws Exception {
        filter = new LoginRateLimitFilter(objectMapper, "172.30.0.10");
        for (int i = 0; i < REGISTRATION_LIMIT; i++) {
            MockHttpServletRequest request = createRegistrationRequest("172.30.0.10");
            request.addHeader("X-Real-IP", "198.51.100.20");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
        }
        MockHttpServletRequest request = createRegistrationRequest("172.30.0.10");
        request.addHeader("X-Real-IP", "198.51.100.20");
        MockHttpServletResponse blocked = new MockHttpServletResponse();
        filter.doFilter(request, blocked, new MockFilterChain());
        assertThat(blocked.getStatus()).isEqualTo(429);

        assertThat(attemptRegistration("198.51.100.21").getStatus()).isEqualTo(200);
    }

    @Test
    void loginGetRequest_passesThrough() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", LOGIN_PATH);
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void loginPost_withinLimit_passesThrough() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", LOGIN_PATH);
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void loginPost_exceedsLimit_returns429() throws Exception {
        // Simulate 10 failed login attempts from the same IP
        for (int i = 0; i < IP_LIMIT; i++) {
            attemptFailedLogin("192.168.1.1");
        }

        // 11th attempt should be blocked
        MockHttpServletRequest request = createLoginRequest("192.168.1.1");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertThat(response.getStatus()).isEqualTo(429);
    }

    @Test
    void loginPost_blockedRequest_returnsRateLimitBody() throws Exception {
        for (int i = 0; i < IP_LIMIT; i++) {
            attemptFailedLogin("10.0.0.1");
        }

        MockHttpServletRequest request = createLoginRequest("10.0.0.1");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());

        assertThat(response.getContentType()).contains("application/json");
        assertThat(response.getContentAsString()).contains("登录尝试过于频繁");
    }

    @Test
    void differentIps_haveIndependentCounters() throws Exception {
        // Exhaust IP A's limit
        for (int i = 0; i < IP_LIMIT; i++) {
            attemptFailedLogin("192.168.1.1");
        }

        // IP B should still be allowed
        MockHttpServletRequest request = createLoginRequest("10.0.0.2");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void xForwardedForHeader_usedForIpResolution() throws Exception {
        // Simulate failed attempts using X-Forwarded-For header
        for (int i = 0; i < IP_LIMIT; i++) {
            MockHttpServletRequest req = createLoginRequest(null);
            req.addHeader("X-Forwarded-For", "203.0.113.5");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            resp.setStatus(400);
            filter.doFilter(req, resp, new MockFilterChain());
        }

        // Next request from that IP should be blocked
        MockHttpServletRequest request = createLoginRequest(null);
        request.addHeader("X-Forwarded-For", "203.0.113.5");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertThat(response.getStatus()).isEqualTo(429);
    }

    @Test
    void successfulLogin_doesNotCountTowardsLimit() throws Exception {
        // Make requests with 200 status (successful login) — should not be counted
        for (int i = 0; i < IP_LIMIT * 2; i++) {
            MockHttpServletRequest req = createLoginRequest("192.168.1.2");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            resp.setStatus(200); // Success
            filter.doFilter(req, resp, new MockFilterChain());
        }

        // Should not be blocked
        MockHttpServletRequest request = createLoginRequest("192.168.1.2");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertThat(response.getStatus()).isNotEqualTo(429);
    }

    @Test
    void loginPost_404Enumeration_triggersRateLimit() throws Exception {
        for (int i = 0; i < IP_LIMIT; i++) {
            MockHttpServletRequest req = createLoginRequest("10.0.0.5");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            resp.setStatus(404);
            filter.doFilter(req, resp, new MockFilterChain());
        }

        MockHttpServletRequest blocked = createLoginRequest("10.0.0.5");
        MockHttpServletResponse blockedResp = new MockHttpServletResponse();
        filter.doFilter(blocked, blockedResp, new MockFilterChain());
        assertThat(blockedResp.getStatus()).isEqualTo(429);
    }

    @Test
    void loginPost_matrixParam_stillRateLimited() throws Exception {
        for (int i = 0; i < IP_LIMIT; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest("POST", LOGIN_PATH + ";jsessionid=abc");
            req.setRemoteAddr("10.0.0.6");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            resp.setStatus(400);
            filter.doFilter(req, resp, new MockFilterChain());
        }

        MockHttpServletRequest blocked = new MockHttpServletRequest("POST", LOGIN_PATH + ";x=1");
        blocked.setRemoteAddr("10.0.0.6");
        MockHttpServletResponse blockedResp = new MockHttpServletResponse();
        filter.doFilter(blocked, blockedResp, new MockFilterChain());
        assertThat(blockedResp.getStatus()).isEqualTo(429);
    }

    // --- helpers ---

    @Test
    void appendedForwardedHeaderCannotSpoofTheClientAddress() throws Exception {
        filter = new LoginRateLimitFilter(objectMapper, "172.30.0.10");
        for (int i = 0; i < IP_LIMIT; i++) {
            MockHttpServletRequest request = createLoginRequest("172.30.0.10");
            request.addHeader("X-Forwarded-For", "203.0.113." + i + ", 198.51.100.10");
            MockHttpServletResponse response = new MockHttpServletResponse();
            response.setStatus(401);
            filter.doFilter(request, response, new MockFilterChain());
        }
        MockHttpServletRequest request = createLoginRequest("172.30.0.10");
        request.addHeader("X-Forwarded-For", "203.0.113.99, 198.51.100.10");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertThat(response.getStatus()).isEqualTo(429);
    }

    @Test
    void trustedProxyChainUsesTheFirstUntrustedHopFromTheRight() throws Exception {
        filter = new LoginRateLimitFilter(objectMapper, "172.30.0.0/24");
        for (int i = 0; i < IP_LIMIT; i++) {
            MockHttpServletRequest request = createLoginRequest("172.30.0.10");
            request.addHeader("X-Forwarded-For", "198.51.100.10, 172.30.0.20");
            request.addHeader("X-Real-IP", "172.30.0.20");
            MockHttpServletResponse response = new MockHttpServletResponse();
            response.setStatus(401);
            filter.doFilter(request, response, new MockFilterChain());
        }
        MockHttpServletRequest request = createLoginRequest("172.30.0.10");
        request.addHeader("X-Forwarded-For", "198.51.100.11, 172.30.0.20");
        request.addHeader("X-Real-IP", "172.30.0.20");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertThat(response.getStatus()).isEqualTo(200);
    }

    @Test
    void configuredDockerProxyKeepsClientCountersIndependent() throws Exception {
        filter = new LoginRateLimitFilter(objectMapper, "172.30.0.10");
        for (int i = 0; i < IP_LIMIT; i++) {
            failedProxiedLogin("172.30.0.10", "198.51.100.10");
        }
        MockHttpServletResponse other = proxiedLogin("172.30.0.10", "198.51.100.11");
        assertThat(other.getStatus()).isEqualTo(200);
        assertThat(proxiedLogin("172.30.0.10", "198.51.100.10").getStatus()).isEqualTo(429);
    }

    @Test
    void configuredProxyCidrIsSupported() throws Exception {
        filter = new LoginRateLimitFilter(objectMapper, "127.0.0.1,172.30.0.0/24");
        for (int i = 0; i < IP_LIMIT; i++) {
            failedProxiedLogin("172.30.0.20", "198.51.100.10");
        }
        assertThat(proxiedLogin("172.30.0.20", "198.51.100.11").getStatus()).isEqualTo(200);
    }

    @Test
    void untrustedClientCannotEvadeLimitWithSpoofedHeaders() throws Exception {
        filter = new LoginRateLimitFilter(objectMapper, "172.30.0.10");
        for (int i = 0; i < IP_LIMIT; i++) {
            failedProxiedLogin("198.51.100.10", "203.0.113." + i);
        }
        assertThat(proxiedLogin("198.51.100.10", "203.0.113.99").getStatus()).isEqualTo(429);
    }

    @Test
    void privateAddressesAreNotAutomaticallyTrusted() throws Exception {
        for (int i = 0; i < IP_LIMIT; i++) {
            failedProxiedLogin("172.30.0.10", "203.0.113." + i);
        }
        assertThat(proxiedLogin("172.30.0.10", "203.0.113.99").getStatus()).isEqualTo(429);
    }

    private MockHttpServletResponse attemptRegistration(String ip) throws Exception {
        MockHttpServletRequest request = createRegistrationRequest(ip);
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }

    private MockHttpServletRequest createRegistrationRequest(String ip) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", REGISTRATION_PATH);
        request.setRemoteAddr(ip);
        return request;
    }

    private MockHttpServletResponse createLoginResponse(String ip) throws Exception {
        MockHttpServletRequest request = createLoginRequest(ip);
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }

    private void failedProxiedLogin(String proxy, String client) throws Exception {
        MockHttpServletRequest request = createLoginRequest(proxy);
        request.addHeader("X-Real-IP", client);
        MockHttpServletResponse response = new MockHttpServletResponse();
        response.setStatus(401);
        filter.doFilter(request, response, new MockFilterChain());
    }

    private MockHttpServletResponse proxiedLogin(String proxy, String client) throws Exception {
        MockHttpServletRequest request = createLoginRequest(proxy);
        request.addHeader("X-Real-IP", client);
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }

    private void attemptFailedLogin(String ip) throws Exception {
        MockHttpServletRequest req = createLoginRequest(ip);
        MockHttpServletResponse resp = new MockHttpServletResponse();
        resp.setStatus(400); // Simulate failed login response
        filter.doFilter(req, resp, new MockFilterChain());
    }

    private MockHttpServletRequest createLoginRequest(String ip) {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", LOGIN_PATH);
        if (ip != null) {
            req.setRemoteAddr(ip);
        }
        return req;
    }
}
