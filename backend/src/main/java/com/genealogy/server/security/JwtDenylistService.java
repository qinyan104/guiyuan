package com.genealogy.server.security;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * 内存级 JWT Access Token JTI 吊销黑名单（带过期清理与容量上限）。
 * 多实例部署时可替换为 Redis SETEX。
 */
@Service
public class JwtDenylistService {

    private static final int MAX_ENTRIES = 100_000;

    private final ConcurrentMap<String, Instant> revokedJtis = new ConcurrentHashMap<>();

    public void revoke(String jti, Instant expiresAt) {
        if (jti == null || jti.isBlank() || expiresAt == null) {
            return;
        }
        Instant now = Instant.now();
        if (!expiresAt.isAfter(now)) {
            return;
        }
        pruneExpired(now);
        if (revokedJtis.size() >= MAX_ENTRIES) {
            // 容量保护：移除最早到期的一项，避免内存无限增长
            revokedJtis.entrySet().stream()
                    .min(java.util.Map.Entry.comparingByValue())
                    .ifPresent(entry -> revokedJtis.remove(entry.getKey()));
        }
        revokedJtis.put(jti, expiresAt);
    }

    public boolean isRevoked(String jti) {
        if (jti == null || jti.isBlank()) {
            return false;
        }
        Instant expiresAt = revokedJtis.get(jti);
        if (expiresAt == null) {
            return false;
        }
        if (!expiresAt.isAfter(Instant.now())) {
            revokedJtis.remove(jti, expiresAt);
            return false;
        }
        return true;
    }

    private void pruneExpired(Instant now) {
        revokedJtis.entrySet().removeIf(entry -> !entry.getValue().isAfter(now));
    }
}
