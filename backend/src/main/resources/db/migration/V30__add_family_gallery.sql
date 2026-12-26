CREATE TABLE family_photos (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    publication_id BIGINT NOT NULL,
    storage_key VARCHAR(255) NOT NULL,
    mime_type VARCHAR(64) NOT NULL,
    title VARCHAR(160),
    taken_year INT,
    taken_date VARCHAR(64),
    location VARCHAR(160),
    story TEXT,
    uploaded_by VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_family_photos_pub_year (publication_id, taken_year, created_at)
);

CREATE TABLE family_photo_tags (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    photo_id BIGINT NOT NULL,
    person_id VARCHAR(100) NOT NULL,
    person_name VARCHAR(120) NOT NULL,
    pos_x DOUBLE NOT NULL,
    pos_y DOUBLE NOT NULL,
    INDEX idx_family_photo_tags_photo (photo_id),
    CONSTRAINT fk_family_photo_tags_photo
        FOREIGN KEY (photo_id) REFERENCES family_photos(id) ON DELETE CASCADE
);
