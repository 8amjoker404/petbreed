-- Seller-controlled listing details, and a place for documented market quotations.
-- A quotation row is only valid when it names a real source.

ALTER TABLE animal_listings DROP CHECK chk_listing_status;

ALTER TABLE animal_listings
  ADD CONSTRAINT chk_listing_status CHECK (status IN (
    'draft', 'pending_review', 'information_required', 'approved', 'published',
    'reserved', 'purchase_pending', 'handover_pending', 'transferred',
    'withdrawn', 'suspended', 'rejected', 'paused', 'sold'
  ));

ALTER TABLE animal_listings
  ADD COLUMN intended_use VARCHAR(32) NOT NULL DEFAULT 'companion' AFTER purpose,
  ADD COLUMN quantity INT UNSIGNED NOT NULL DEFAULT 1 AFTER intended_use,
  ADD COLUMN condition_notes VARCHAR(2000) NULL AFTER vaccination_summary,
  ADD COLUMN view_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER collection_notes,
  ADD COLUMN enquiry_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER view_count,
  ADD CONSTRAINT chk_listing_use CHECK (intended_use IN (
    'companion', 'breeding', 'dairy', 'meat', 'poultry', 'working', 'other'
  ));

CREATE TABLE market_quotations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  species_id SMALLINT UNSIGNED NOT NULL,
  breed_id INT UNSIGNED NULL,
  country_code CHAR(2) NOT NULL,
  currency_code CHAR(3) NOT NULL,
  price_minor BIGINT NULL,
  price_min_minor BIGINT NULL,
  price_max_minor BIGINT NULL,
  unit VARCHAR(32) NOT NULL,
  source_name VARCHAR(180) NOT NULL,
  source_url VARCHAR(500) NOT NULL,
  observed_on DATE NOT NULL,
  valid_until DATE NULL,
  notes VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_market_quote (species_id, country_code, observed_on),
  CONSTRAINT fk_mq_species FOREIGN KEY (species_id) REFERENCES animal_species (id),
  CONSTRAINT fk_mq_breed FOREIGN KEY (breed_id) REFERENCES animal_breeds (id),
  CONSTRAINT fk_mq_country FOREIGN KEY (country_code) REFERENCES countries (code),
  CONSTRAINT fk_mq_currency FOREIGN KEY (currency_code) REFERENCES currencies (code),
  CONSTRAINT chk_mq_unit CHECK (unit IN ('animal', 'kilogram', 'head', 'batch', 'dozen')),
  CONSTRAINT chk_mq_price CHECK (price_minor IS NOT NULL OR price_min_minor IS NOT NULL)
) ENGINE=InnoDB;
