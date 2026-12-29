package com.genealogy.server.config;

import com.genealogy.server.security.JwtAuthenticationFilter;
import com.genealogy.server.security.LoginRateLimitFilter;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;
import java.util.Set;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    /** 单进程部署时随 jar 分发的静态资源目录（见 WebConfig 的 SPA 回退）。 */
    private static final List<String> STATIC_PATH_PREFIXES = List.of("/assets/", "/fonts/", "/vrain/");

    /** 根目录静态文件的后缀：图片、字体、脚本、清单。 */
    private static final Set<String> STATIC_EXTENSIONS = Set.of(
            "png", "svg", "jpg", "jpeg", "webp", "ico", "gif",
            "ttf", "otf", "woff", "woff2", "js", "css", "map", "webmanifest");

    private final JwtAuthenticationFilter jwtAuthFilter;
    private final LoginRateLimitFilter loginRateLimitFilter;
    private final List<String> allowedOrigins;
    private final boolean publicApiDocs;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthFilter,
                          LoginRateLimitFilter loginRateLimitFilter,
                          @Value("${app.cors.allowed-origins}") String allowedOrigins,
                          @Value("${app.api-docs.public:false}") boolean publicApiDocs) {
        this.jwtAuthFilter = jwtAuthFilter;
        this.loginRateLimitFilter = loginRateLimitFilter;
        this.allowedOrigins = List.of(allowedOrigins.split(","));
        this.publicApiDocs = publicApiDocs;
    }

    @Bean
    public BCryptPasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .csrf(AbstractHttpConfigurer::disable)
            .authorizeHttpRequests(auth -> {
                auth.requestMatchers(HttpMethod.OPTIONS, "/**").permitAll();
                auth.requestMatchers(
                    "/api/auth/login",
                    "/api/auth/register",
                    "/api/auth/refresh",
                    "/api/auth/logout",
                    "/api/health"
                ).permitAll();
                if (publicApiDocs) {
                    auth.requestMatchers("/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**").permitAll();
                } else {
                    auth.requestMatchers("/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs", "/v3/api-docs/**").authenticated();
                }
                auth.requestMatchers(HttpMethod.GET, "/api/photos/avatars/**").permitAll();
                auth.requestMatchers("/api/shares/**").permitAll();
                auth.requestMatchers(SecurityConfig::isStaticOrSpaNavigation).permitAll();
                auth.anyRequest().authenticated();
            })
            .headers(headers -> headers
                .referrerPolicy(referrer -> referrer
                    .policy(org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                .contentSecurityPolicy(csp -> csp
                    .policyDirectives("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'"))
            )
            .sessionManagement(session -> session
                .sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .exceptionHandling(exceptions -> exceptions
                .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
            .addFilterBefore(loginRateLimitFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    /**
     * 单进程部署时前端产物由本进程提供：
     * 浏览器导航（Accept: text/html）、静态资源与 SPA 深链接不需要登录；
     * 所有 /api 请求仍然必须过鉴权，避免把接口误开放。
     */
    private static boolean isStaticOrSpaNavigation(HttpServletRequest request) {
        String method = request.getMethod();
        if (!HttpMethod.GET.matches(method) && !HttpMethod.HEAD.matches(method)) {
            return false;
        }
        String path = request.getRequestURI();
        if (path == null || path.startsWith("/api/")
                || path.startsWith("/v3/api-docs")
                || path.startsWith("/swagger-ui")
                || path.equals("/swagger-ui.html")
                || path.startsWith("/actuator")
                || path.equals("/error")) {
            return false;
        }
        if (STATIC_PATH_PREFIXES.stream().anyMatch(path::startsWith)) {
            return true;
        }
        String accept = request.getHeader("Accept");
        if (accept != null && accept.contains("text/html")) {
            return true;
        }
        int dot = path.lastIndexOf('.');
        return dot > 0 && STATIC_EXTENSIONS.contains(path.substring(dot + 1).toLowerCase());
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(allowedOrigins);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);
        configuration.setExposedHeaders(List.of("Set-Cookie"));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
