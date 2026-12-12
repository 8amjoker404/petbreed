ALTER TABLE verification_requests ADD COLUMN identity_document_type VARCHAR(32) NULL, ADD COLUMN issuing_country CHAR(2) NULL;
ALTER TABLE verification_documents ADD COLUMN document_side VARCHAR(20) NULL, ADD UNIQUE KEY uq_verification_document_side (request_id,document_side);
