-- One entry per receipt or batch of anonymous gifts received outside checkout.
CREATE TABLE IF NOT EXISTS pet_anonymous_donations (
  request_id CHAR(36) PRIMARY KEY,
  fundraiser_id CHAR(36) NOT NULL,
  amount_minor BIGINT UNSIGNED NOT NULL,
  gift_count INT UNSIGNED NOT NULL,
  recorded_by BIGINT UNSIGNED NOT NULL,
  sandbox BOOLEAN NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (sandbox, fundraiser_id),
  FOREIGN KEY (fundraiser_id) REFERENCES pet_fundraisers(id),
  FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
