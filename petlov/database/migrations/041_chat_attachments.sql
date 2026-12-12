ALTER TABLE message_attachments ADD COLUMN original_name VARCHAR(255) NULL, ADD COLUMN size_bytes INT UNSIGNED NULL, ADD COLUMN storage_driver VARCHAR(16) NOT NULL DEFAULT 'local';
