ALTER TABLE payment_intents
  ADD COLUMN checkout_url VARCHAR(500) NULL AFTER provider_reference,
  ADD COLUMN provider_fee_minor BIGINT NOT NULL DEFAULT 0 AFTER amount_minor,
  ADD COLUMN settlement_currency CHAR(3) NULL AFTER currency_code,
  ADD COLUMN settlement_amount_minor BIGINT NULL AFTER settlement_currency;

ALTER TABLE market_quotations
  ADD COLUMN match_kind VARCHAR(24) NOT NULL DEFAULT 'exact' AFTER notes;

CREATE TABLE order_disputes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  opened_by BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(40) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  reason VARCHAR(1000) NOT NULL,
  resolution VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  resolved_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_dispute_public (public_id),
  KEY idx_dispute_order (order_id, status),
  CONSTRAINT fk_dispute_order FOREIGN KEY (order_id) REFERENCES orders (id),
  CONSTRAINT fk_dispute_user FOREIGN KEY (opened_by) REFERENCES users (id),
  CONSTRAINT chk_dispute_status CHECK (status IN ('open', 'resolved', 'rejected')),
  CONSTRAINT chk_dispute_kind CHECK (kind IN ('complaint', 'refund_request', 'order_dispute'))
) ENGINE=InnoDB;

CREATE TABLE order_collections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  place VARCHAR(255) NOT NULL,
  scheduled_at DATETIME(3) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  note VARCHAR(500) NULL,
  updated_by BIGINT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_collection_order (order_id),
  CONSTRAINT fk_collection_order FOREIGN KEY (order_id) REFERENCES orders (id),
  CONSTRAINT fk_collection_user FOREIGN KEY (updated_by) REFERENCES users (id),
  CONSTRAINT chk_collection_status CHECK (status IN ('scheduled', 'ready', 'collected', 'cancelled'))
) ENGINE=InnoDB;
