-- Payment orchestration, regional availability, and the double-entry ledger.
-- Amounts are integer minor units. Crypto quantities use the asset scale.

CREATE TABLE payment_providers (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'inactive',
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_code (code),
  CONSTRAINT chk_provider_status CHECK (status IN ('inactive', 'sandbox', 'live'))
) ENGINE=InnoDB;

CREATE TABLE payment_methods (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(64) NOT NULL,
  provider_id SMALLINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_method_code (code),
  CONSTRAINT fk_method_provider FOREIGN KEY (provider_id) REFERENCES payment_providers (id)
) ENGINE=InnoDB;

CREATE TABLE regional_payment_methods (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  method_id SMALLINT UNSIGNED NOT NULL,
  country_code CHAR(2) NOT NULL,
  currency_code CHAR(3) NOT NULL,
  transaction_category VARCHAR(32) NOT NULL,
  availability VARCHAR(40) NOT NULL,
  customer_message VARCHAR(255) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_regional_method (method_id, country_code, currency_code, transaction_category),
  CONSTRAINT fk_rpm_method FOREIGN KEY (method_id) REFERENCES payment_methods (id),
  CONSTRAINT fk_rpm_country FOREIGN KEY (country_code) REFERENCES countries (code),
  CONSTRAINT fk_rpm_currency FOREIGN KEY (currency_code) REFERENCES currencies (code),
  CONSTRAINT chk_rpm_avail CHECK (availability IN (
    'available', 'region_blocked', 'inactive', 'maintenance', 'missing_credentials', 'provider_outage'
  ))
) ENGINE=InnoDB;

CREATE TABLE supported_crypto_assets (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(16) NOT NULL,
  name VARCHAR(80) NOT NULL,
  minor_scale TINYINT UNSIGNED NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_asset_code (code)
) ENGINE=InnoDB;

CREATE TABLE supported_crypto_networks (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  asset_id SMALLINT UNSIGNED NOT NULL,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(80) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_asset_network (asset_id, code),
  CONSTRAINT fk_network_asset FOREIGN KEY (asset_id) REFERENCES supported_crypto_assets (id)
) ENGINE=InnoDB;

CREATE TABLE payment_intents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  provider_code VARCHAR(64) NOT NULL,
  method_code VARCHAR(64) NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  status VARCHAR(40) NOT NULL,
  provider_reference VARCHAR(120) NULL,
  expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_intent_public (public_id),
  KEY idx_intent_order (order_id),
  CONSTRAINT fk_intent_order FOREIGN KEY (order_id) REFERENCES orders (id),
  CONSTRAINT chk_intent_status CHECK (status IN (
    'requires_payment', 'pending', 'underpaid', 'overpaid', 'confirmed',
    'expired', 'refunded', 'partially_refunded', 'failed'
  ))
) ENGINE=InnoDB;

CREATE TABLE payment_quotes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  intent_id BIGINT UNSIGNED NOT NULL,
  asset_code VARCHAR(16) NOT NULL,
  network_code VARCHAR(32) NOT NULL,
  fiat_amount_minor BIGINT NOT NULL,
  fiat_currency CHAR(3) NOT NULL,
  crypto_amount DECIMAL(36, 18) NOT NULL,
  rate DECIMAL(36, 18) NOT NULL,
  pay_address VARCHAR(180) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_quote_public (public_id),
  KEY idx_quote_intent (intent_id),
  CONSTRAINT fk_quote_intent FOREIGN KEY (intent_id) REFERENCES payment_intents (id)
) ENGINE=InnoDB;

CREATE TABLE payment_webhook_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_code VARCHAR(64) NOT NULL,
  event_id VARCHAR(120) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_webhook_event (provider_code, event_id)
) ENGINE=InnoDB;

CREATE TABLE payment_transactions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  intent_id BIGINT UNSIGNED NOT NULL,
  provider_event_id VARCHAR(120) NOT NULL,
  tx_reference VARCHAR(180) NULL,
  crypto_amount DECIMAL(36, 18) NULL,
  confirmations INT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_payment_tx_event (intent_id, provider_event_id),
  CONSTRAINT fk_ptx_intent FOREIGN KEY (intent_id) REFERENCES payment_intents (id)
) ENGINE=InnoDB;

CREATE TABLE payment_allocations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  transaction_id BIGINT UNSIGNED NOT NULL,
  seller_order_id BIGINT UNSIGNED NOT NULL,
  amount_minor BIGINT NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_alloc_tx FOREIGN KEY (transaction_id) REFERENCES payment_transactions (id),
  CONSTRAINT fk_alloc_so FOREIGN KEY (seller_order_id) REFERENCES seller_orders (id)
) ENGINE=InnoDB;

CREATE TABLE payment_refunds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  intent_id BIGINT UNSIGNED NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  status VARCHAR(32) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  provider_reference VARCHAR(120) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_refund_public (public_id),
  CONSTRAINT fk_refund_intent FOREIGN KEY (intent_id) REFERENCES payment_intents (id),
  CONSTRAINT chk_refund_status CHECK (status IN ('pending', 'submitted', 'confirmed', 'failed', 'provider_unavailable'))
) ENGINE=InnoDB;

CREATE TABLE ledger_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(120) NOT NULL,
  name VARCHAR(180) NOT NULL,
  account_type VARCHAR(16) NOT NULL,
  organization_id BIGINT UNSIGNED NULL,
  currency_code CHAR(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ledger_account (code, currency_code),
  CONSTRAINT fk_la_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_la_currency FOREIGN KEY (currency_code) REFERENCES currencies (code),
  CONSTRAINT chk_la_type CHECK (account_type IN ('asset', 'liability', 'income', 'expense'))
) ENGINE=InnoDB;

CREATE TABLE ledger_transactions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  description VARCHAR(255) NOT NULL,
  reference_type VARCHAR(64) NOT NULL,
  reference_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ledger_tx_public (public_id),
  UNIQUE KEY uq_ledger_reference (reference_type, reference_id)
) ENGINE=InnoDB;

CREATE TABLE ledger_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  transaction_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  direction VARCHAR(8) NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_entries_tx (transaction_id),
  KEY idx_entries_account (account_id),
  CONSTRAINT fk_le_tx FOREIGN KEY (transaction_id) REFERENCES ledger_transactions (id),
  CONSTRAINT fk_le_account FOREIGN KEY (account_id) REFERENCES ledger_accounts (id),
  CONSTRAINT chk_le_direction CHECK (direction IN ('debit', 'credit')),
  CONSTRAINT chk_le_amount CHECK (amount_minor > 0)
) ENGINE=InnoDB;

CREATE TABLE commission_rules (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  country_code CHAR(2) NULL,
  transaction_category VARCHAR(32) NOT NULL,
  seller_capability VARCHAR(64) NULL,
  rate_bps INT UNSIGNED NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_commission_country FOREIGN KEY (country_code) REFERENCES countries (code)
) ENGINE=InnoDB;

CREATE TABLE seller_settlements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  organization_id BIGINT UNSIGNED NOT NULL,
  currency_code CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL,
  status VARCHAR(40) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_settlement_public (public_id),
  CONSTRAINT fk_set_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT chk_set_status CHECK (status IN ('recorded', 'awaiting_provider', 'submitted', 'paid', 'failed'))
) ENGINE=InnoDB;

CREATE TABLE settlement_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  settlement_id BIGINT UNSIGNED NOT NULL,
  seller_order_id BIGINT UNSIGNED NOT NULL,
  amount_minor BIGINT NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_si_set FOREIGN KEY (settlement_id) REFERENCES seller_settlements (id),
  CONSTRAINT fk_si_so FOREIGN KEY (seller_order_id) REFERENCES seller_orders (id)
) ENGINE=InnoDB;

CREATE TABLE reconciliation_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  intent_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_recon_intent FOREIGN KEY (intent_id) REFERENCES payment_intents (id)
) ENGINE=InnoDB;

CREATE TABLE subscriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  subscriber_user_id BIGINT UNSIGNED NULL,
  organization_id BIGINT UNSIGNED NULL,
  plan_code VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sub_public (public_id),
  CONSTRAINT fk_sub_user FOREIGN KEY (subscriber_user_id) REFERENCES users (id),
  CONSTRAINT fk_sub_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT chk_sub_status CHECK (status IN ('pending_invoice', 'active', 'past_due', 'cancelled'))
) ENGINE=InnoDB;

CREATE TABLE subscription_invoices (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subscription_id BIGINT UNSIGNED NOT NULL,
  payment_intent_id BIGINT UNSIGNED NULL,
  amount_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  status VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_sinv_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions (id),
  CONSTRAINT fk_sinv_intent FOREIGN KEY (payment_intent_id) REFERENCES payment_intents (id)
) ENGINE=InnoDB;

CREATE TABLE exchange_rates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  base_code CHAR(3) NOT NULL,
  quote_code VARCHAR(16) NOT NULL,
  rate DECIMAL(36, 18) NOT NULL,
  source VARCHAR(64) NOT NULL,
  as_of DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_fx (base_code, quote_code, as_of)
) ENGINE=InnoDB;
