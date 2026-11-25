CREATE TABLE person_claims (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    publication_id BIGINT NOT NULL,
    person_db_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    verify_note VARCHAR(500) NULL,
    reviewed_by BIGINT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_claim_pub_person (publication_id, person_db_id),
    INDEX idx_claim_user (user_id)
);

CREATE TABLE person_claim_invites (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    publication_id BIGINT NOT NULL,
    person_db_id BIGINT NOT NULL,
    code VARCHAR(32) NOT NULL UNIQUE,
    created_by BIGINT NOT NULL,
    expires_at DATETIME NOT NULL,
    used_by_user_id BIGINT NULL,
    used_at DATETIME NULL,
    created_at DATETIME NOT NULL,
    INDEX idx_invite_pub (publication_id)
);

DROP TABLE IF EXISTS person_accounts;
