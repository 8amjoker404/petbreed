ALTER TABLE verification_requests ADD COLUMN review_note VARCHAR(2000) NULL;
ALTER TABLE verification_documents ADD COLUMN storage_driver VARCHAR(16) NOT NULL DEFAULT 'local', ADD COLUMN size_bytes INT UNSIGNED NULL;
