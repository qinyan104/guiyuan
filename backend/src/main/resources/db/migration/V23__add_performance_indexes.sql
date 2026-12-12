CREATE INDEX idx_audit_logs_target_action_created ON audit_logs (target_type, target_id, action, created_at);
CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at);
CREATE INDEX idx_persons_mount_target ON persons (is_mount_point, target_publication_id);
CREATE INDEX idx_photos_person_db_id ON photos (person_db_id);
