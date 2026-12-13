ALTER TABLE family_members
    ADD COLUMN relation_type VARCHAR(20) NULL;

ALTER TABLE persons
    ADD COLUMN primary_parent_family_id VARCHAR(64) NULL;
