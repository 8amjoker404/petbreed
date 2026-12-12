-- Receiving wallets and chain payment records.
-- Addresses are public receiving addresses. Private keys are never stored.

ALTER TABLE payment_intents DROP CHECK chk_intent_status;
ALTER TABLE payment_intents ADD CONSTRAINT chk_intent_status CHECK (status IN (
  'requires_payment', 'pending', 'detected', 'confirming', 'underpaid', 'overpaid',
  'confirmed', 'review', 'information_required', 'expired', 'refund_pending',
  'refunded', 'partially_refunded', 'failed'
));

CREATE TABLE receiving_wallets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  asset_code VARCHAR(16) NOT NULL,
  network_code VARCHAR(32) NOT NULL,
  address VARCHAR(180) NOT NULL,
  label VARCHAR(120) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  verification_available TINYINT(1) NOT NULL DEFAULT 0,
  required_confirmations INT UNSIGNED NOT NULL,
  minimum_amount_minor BIGINT NOT NULL DEFAULT 0,
  configured_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_connectivity_check DATETIME(3) NULL,
  configured_by BIGINT UNSIGNED NOT NULL,
  replaced_by_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_receiving_wallet_public (public_id),
  KEY idx_receiving_wallet_lookup (asset_code, network_code, enabled),
  CONSTRAINT fk_receiving_wallet_user FOREIGN KEY (configured_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE receiving_wallet_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  wallet_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(32) NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  before_json JSON NULL,
  after_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_wallet_audit_wallet (wallet_id),
  CONSTRAINT fk_wallet_audit_wallet FOREIGN KEY (wallet_id) REFERENCES receiving_wallets (id),
  CONSTRAINT fk_wallet_audit_user FOREIGN KEY (actor_user_id) REFERENCES users (id)
) ENGINE=InnoDB;

ALTER TABLE payment_quotes
  ADD COLUMN wallet_id BIGINT UNSIGNED NULL AFTER pay_address,
  ADD COLUMN rate_observed_at DATETIME(3) NULL AFTER rate,
  ADD COLUMN rate_source VARCHAR(64) NULL AFTER rate_observed_at,
  ADD KEY idx_quote_address (pay_address, status);

CREATE TABLE chain_transfers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  network_code VARCHAR(32) NOT NULL,
  tx_hash VARCHAR(128) NOT NULL,
  output_index VARCHAR(64) NOT NULL,
  quote_id BIGINT UNSIGNED NULL,
  intent_id BIGINT UNSIGNED NULL,
  amount_text VARCHAR(80) NOT NULL,
  confirmations INT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_chain_output (network_code, tx_hash, output_index),
  CONSTRAINT fk_chain_quote FOREIGN KEY (quote_id) REFERENCES payment_quotes (id),
  CONSTRAINT fk_chain_intent FOREIGN KEY (intent_id) REFERENCES payment_intents (id)
) ENGINE=InnoDB;

CREATE TABLE payment_submissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  intent_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  tx_hash VARCHAR(128) NULL,
  note VARCHAR(1000) NULL,
  storage_key VARCHAR(255) NULL,
  mime_type VARCHAR(80) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'under_review',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_submission_public (public_id),
  KEY idx_submission_intent (intent_id),
  CONSTRAINT fk_submission_intent FOREIGN KEY (intent_id) REFERENCES payment_intents (id),
  CONSTRAINT fk_submission_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT chk_submission_status CHECK (status IN (
    'under_review', 'information_required', 'verified', 'rejected', 'duplicate', 'escalated'
  ))
) ENGINE=InnoDB;

CREATE TABLE chain_worker_heartbeats (
  network_code VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL,
  detail VARCHAR(255) NULL,
  checked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (network_code)
) ENGINE=InnoDB;

CREATE TABLE rate_observations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  asset_code VARCHAR(16) NOT NULL,
  currency_code CHAR(3) NOT NULL,
  rate_text VARCHAR(40) NOT NULL,
  source VARCHAR(64) NOT NULL,
  observed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_rate_asset (asset_code, currency_code, observed_at)
) ENGINE=InnoDB;
