-- Keep legacy BLOBs readable while photo content moves to app.upload.dir.
ALTER TABLE photos ADD COLUMN storage_key VARCHAR(255) NULL;
ALTER TABLE photos ADD COLUMN sha256 VARCHAR(64) NULL;
ALTER TABLE photos ADD COLUMN size_bytes BIGINT NULL;
ALTER TABLE photos MODIFY COLUMN data LONGBLOB NULL;
CREATE INDEX idx_photos_storage_key ON photos (storage_key);
