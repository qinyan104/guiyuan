package com.genealogy.server.dto;

public final class ShareLinkResponses {
    private ShareLinkResponses() {}

    public record Created(String token, Long id, String expiresAt) {}
    public record Entry(Long id, String status, boolean allowExport, String expiresAt,
                        String createdAt, String revokedAt, boolean expired) {}
}
