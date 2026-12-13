-- Remove the unused publishing engine tables in reverse foreign-key dependency order.
DROP TABLE IF EXISTS draft_sync_logs;
DROP TABLE IF EXISTS sheet_element_overrides;
DROP TABLE IF EXISTS book_person_details;
DROP TABLE IF EXISTS book_sheets;
DROP TABLE IF EXISTS book_drafts;
DROP TABLE IF EXISTS book_documents;
