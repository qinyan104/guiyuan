package com.genealogy.server.security;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtDenylistServiceTest {

    @Test
    void revokeMarksJtiAsRevokedUntilExpiration() {
        JwtDenylistService service = new JwtDenylistService();
        service.revoke("jti-active", Instant.now().plusSeconds(60));
        assertTrue(service.isRevoked("jti-active"));
        assertFalse(service.isRevoked("jti-other"));
    }

    @Test
    void expiredOrBlankJtiIsNotRetained() {
        JwtDenylistService service = new JwtDenylistService();
        service.revoke("jti-expired", Instant.now().minusSeconds(1));
        service.revoke("  ", Instant.now().plusSeconds(60));
        service.revoke(null, Instant.now().plusSeconds(60));
        assertFalse(service.isRevoked("jti-expired"));
        assertFalse(service.isRevoked("  "));
        assertFalse(service.isRevoked(null));
    }
}
