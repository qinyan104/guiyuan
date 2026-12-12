package com.genealogy.server.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.security.LoginRateLimitFilter;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.yaml.snakeyaml.Yaml;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class DeploymentProxyConfigurationTest {
    @ParameterizedTest
    @ValueSource(strings = {"docker-compose.yml", "docker-compose.dev.yml", "docker-compose.deploy.yml"})
    @SuppressWarnings("unchecked")
    void defaultTrustIsLimitedToTheActualNginxAddressAndCannotBeSpoofedByLanClients(String file) throws Exception {
        Path compose = Path.of(System.getProperty("basedir", "."), "..", "release", file);
        Map<String, Object> document = new Yaml().load(Files.readString(compose));
        Map<String, Map<String, Object>> services = (Map<String, Map<String, Object>>) document.get("services");
        Map<String, Object> backendEnv = (Map<String, Object>) services.get("backend").get("environment");
        String trusted = defaultValue((String) backendEnv.get("APP_TRUSTED_PROXIES"));
        Map<String, Map<String, Object>> frontendNetworks =
                (Map<String, Map<String, Object>>) services.get("frontend").get("networks");
        String proxy = defaultValue((String) frontendNetworks.get("guiyuan-net").get("ipv4_address"));
        assertThat(trusted).isEqualTo(proxy).doesNotContain("/", ",");

        LoginRateLimitFilter filter = new LoginRateLimitFilter(new ObjectMapper(), trusted);
        for (int i = 0; i < 10; i++) {
            MockHttpServletRequest request = request(proxy, "203.0.113." + i);
            MockHttpServletResponse response = new MockHttpServletResponse();
            response.setStatus(401);
            filter.doFilter(request, response, new MockFilterChain());
        }
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request(proxy, "203.0.113.99"), response, new MockFilterChain());
        assertThat(response.getStatus()).isEqualTo(429);
    }

    private MockHttpServletRequest request(String proxy, String forgedPrefix) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr(proxy);
        request.addHeader("X-Forwarded-For", forgedPrefix + ", 172.20.0.42");
        request.addHeader("X-Real-IP", "172.20.0.42");
        return request;
    }

    private String defaultValue(String expression) {
        while (expression.startsWith("${") && expression.endsWith("}")) {
            expression = expression.substring(expression.indexOf(":-") + 2, expression.length() - 1);
        }
        return expression;
    }
}
