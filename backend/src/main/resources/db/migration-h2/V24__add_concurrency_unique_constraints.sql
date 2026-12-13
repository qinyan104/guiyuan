-- H2 变体：MySQL 生成列 + 内联 UNIQUE INDEX 改写为独立索引语句
ALTER TABLE person_claims
    ADD COLUMN active_person_db_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'ACTIVE' THEN person_db_id ELSE NULL END);
ALTER TABLE person_claims
    ADD COLUMN pending_claim_user_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN user_id ELSE NULL END);

CREATE UNIQUE INDEX uk_person_claims_active_person ON person_claims (publication_id, active_person_db_id);
CREATE UNIQUE INDEX uk_person_claims_pending_user ON person_claims (publication_id, person_db_id, pending_claim_user_id);

ALTER TABLE branch_sync_requests
    ADD COLUMN pending_target_revision BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN target_revision ELSE NULL END);

CREATE UNIQUE INDEX uk_bsr_pending ON branch_sync_requests (branch_publication_id, master_publication_id, mount_person_id, pending_target_revision);

DELETE FROM photos
WHERE person_db_id IS NOT NULL
  AND person_db_id NOT IN (SELECT id FROM persons);
