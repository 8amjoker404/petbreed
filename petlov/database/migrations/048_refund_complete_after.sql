ALTER TABLE crypto_refund_requests
  ADD COLUMN complete_after DATETIME(3) NULL AFTER sent_at;
