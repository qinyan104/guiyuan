CREATE TABLE branch_sync_requests (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    master_publication_id BIGINT NOT NULL,
    mount_person_id VARCHAR(64) NOT NULL,
    branch_publication_id BIGINT NOT NULL,
    submitted_by_user_id BIGINT NOT NULL,
    target_revision BIGINT NOT NULL,
    accepted_revision BIGINT NULL,
    summary VARCHAR(500) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    reviewed_by_user_id BIGINT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX idx_bsr_master (master_publication_id, status),
    INDEX idx_bsr_branch (branch_publication_id)
);
