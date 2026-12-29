CREATE TABLE publication_book_configs (
    publication_id BIGINT PRIMARY KEY,
    config_json TEXT NOT NULL,
    updated_by BIGINT,
    updated_at DATETIME,
    CONSTRAINT fk_publication_book_configs_publication
        FOREIGN KEY (publication_id) REFERENCES publications(id) ON DELETE CASCADE
);
