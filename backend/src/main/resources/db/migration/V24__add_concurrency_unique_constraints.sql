-- Enforce DB-level uniqueness for mutually exclusive claim & sync states (MySQL 8 generated columns)
ALTER TABLE person_claims
    ADD COLUMN active_person_db_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'ACTIVE' THEN person_db_id ELSE NULL END) STORED,
    ADD COLUMN pending_claim_user_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN user_id ELSE NULL END) STORED,
    ADD UNIQUE INDEX uk_person_claims_active_person (publication_id, active_person_db_id),
    ADD UNIQUE INDEX uk_person_claims_pending_user (publication_id, person_db_id, pending_claim_user_id);

ALTER TABLE branch_sync_requests
    ADD COLUMN pending_target_revision BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN target_revision ELSE NULL END) STORED,
    ADD UNIQUE INDEX uk_bsr_pending (branch_publication_id, master_publication_id, mount_person_id, pending_target_revision);

-- Clean up any existing orphaned photos left by historical deletes
DELETE FROM photos
WHERE person_db_id IS NOT NULL
  AND person_db_id NOT IN (SELECT id FROM persons);
