package com.genealogy.server.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.dto.ApiResponse;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.web.util.matcher.IpAddressMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Arrays;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Component
public class LoginRateLimitFilter extends OncePerRequestFilter {

    private static final int IP_LIMIT = 10;
    private static final long WINDOW_MS = 300_000; // 5 minutes
    private static final long BLOCK_MS = 900_000;  // 15 minutes
    private static final int MAX_TRACKED_IPS = 10_000;

    private final ConcurrentMap<String, List<Instant>> ipAttempts = new ConcurrentHashMap<>();
    private final ConcurrentMap<String, Instant> ipBlocked = new ConcurrentHashMap<>();

    private final ObjectMapper objectMapper;
    private final List<IpAddressMatcher> trustedProxies;

    public LoginRateLimitFilter(ObjectMapper objectMapper) {
        this(objectMapper, "127.0.0.1,::1");
    }

    @Autowired
    public LoginRateLimitFilter(ObjectMapper objectMapper,
            @Value("${app.security.trusted-proxies:127.0.0.1,::1}") String trustedProxies) {
        this.objectMapper = objectMapper;
        this.trustedProxies = Arrays.stream(trustedProxies.split(","))
                .map(String::trim).filter(value -> !value.isEmpty()).map(IpAddressMatcher::new).toList();
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain) throws ServletException, IOException {

        if (!"POST".equals(request.getMethod()) || !isLoginPath(request)) {
            filterChain.doFilter(request, response);
            return;
        }

        String ip = getClientIp(request);
        Instant now = Instant.now();
        ipBlocked.entrySet().removeIf(entry -> !now.isBefore(entry.getValue()));

        // Check IP block
        Instant ipBlockExpiry = ipBlocked.get(ip);
        if (ipBlockExpiry != null && now.isBefore(ipBlockExpiry)) {
            writeRateLimitResponse(response, ipBlockExpiry);
            return;
        } else if (ipBlockExpiry != null) {
            ipBlocked.remove(ip);
        }

        filterChain.doFilter(request, response);

        // After the request, check if it was a failed login (400/401/404 status)
        int status = response.getStatus();
        if (status == HttpStatus.BAD_REQUEST.value()
                || status == HttpStatus.UNAUTHORIZED.value()
                || status == HttpStatus.NOT_FOUND.value()) {
            recordIpAttempt(ip, now);
        }
    }

    private void recordIpAttempt(String ip, Instant now) {
        ipAttempts.entrySet().removeIf(entry -> {
            List<Instant> values = entry.getValue();
            synchronized (values) {
                values.removeIf(t -> t.plusMillis(WINDOW_MS).isBefore(now));
                return values.isEmpty();
            }
        });
        if (ipAttempts.size() >= MAX_TRACKED_IPS) {
            ipAttempts.entrySet().stream().findAny().ifPresent(entry -> ipAttempts.remove(entry.getKey(), entry.getValue()));
        }
        ipAttempts.compute(ip, (k, existing) -> {
            List<Instant> attempts = existing != null ? existing : new java.util.ArrayList<>();
            attempts.removeIf(t -> t.plusMillis(WINDOW_MS).isBefore(now));
            attempts.add(now);
            if (attempts.size() >= IP_LIMIT) {
                if (ipBlocked.size() >= MAX_TRACKED_IPS) {
                    ipBlocked.keySet().stream().findAny().ifPresent(ipBlocked::remove);
                }
                ipBlocked.put(ip, now.plusMillis(BLOCK_MS));
                return null;
            }
            return attempts;
        });
    }

    private void writeRateLimitResponse(HttpServletResponse response, Instant blockExpiry) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType("application/json;charset=UTF-8");
        long secondsLeft = java.time.Duration.between(Instant.now(), blockExpiry).getSeconds();
        ApiResponse<?> body = ApiResponse.error(429, "登录尝试过于频繁，请 " + secondsLeft + " 秒后再试");
        response.getWriter().write(objectMapper.writeValueAsString(body));
    }

    private String getClientIp(HttpServletRequest request) {
        String remoteAddr = request.getRemoteAddr();
        // Only configured proxy addresses may supply the original client IP.
        if (isTrustedProxy(remoteAddr)) {
            String xff = request.getHeader("X-Forwarded-For");
            if (xff != null && !xff.isBlank()) {
                String[] hops = xff.split(",", -1);
                String candidate = remoteAddr;
                // Proxies append their peer: stop at the nearest untrusted hop, not a spoofable prefix.
                for (int i = hops.length - 1; i >= 0; i--) {
                    candidate = hops[i].trim();
                    if (!isIpLiteral(candidate)) return remoteAddr;
                    if (!isTrustedProxy(candidate)) return candidate;
                }
                return candidate;
            }
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && isIpLiteral(realIp.trim())) {
                return realIp.trim();
            }
        }
        return remoteAddr;
    }

    private boolean isTrustedProxy(String ip) {
        return ip != null && trustedProxies.stream().anyMatch(proxy -> proxy.matches(ip));
    }

    private boolean isIpLiteral(String ip) {
        if (ip.contains(":")) {
            if (!ip.matches("[0-9a-fA-F:.]+")) return false;
            try {
                new IpAddressMatcher(ip);
                return true;
            } catch (IllegalArgumentException e) {
                return false;
            }
        }
        String[] octets = ip.split("\\.", -1);
        if (octets.length != 4) return false;
        for (String octet : octets) {
            if (!octet.matches("[0-9]{1,3}") || Integer.parseInt(octet) > 255) return false;
        }
        return true;
    }

    private static boolean isLoginPath(HttpServletRequest request) {
        String uri = request.getRequestURI();
        if (uri == null) {
            return false;
        }
        int semicolon = uri.indexOf(';');
        if (semicolon >= 0) {
            uri = uri.substring(0, semicolon);
        }
        return uri.endsWith("/api/auth/login");
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !isLoginPath(request);
    }
}
