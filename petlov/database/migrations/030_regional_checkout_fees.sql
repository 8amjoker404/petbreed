CREATE TABLE IF NOT EXISTS regional_checkout_fees (
  country_code CHAR(2) NOT NULL,
  fee_bps SMALLINT UNSIGNED NOT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'automatic',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (country_code),
  CONSTRAINT fk_regional_checkout_country FOREIGN KEY (country_code) REFERENCES countries (code),
  CONSTRAINT chk_regional_checkout_bps CHECK (fee_bps BETWEEN 300 AND 800),
  CONSTRAINT chk_regional_checkout_source CHECK (source IN ('automatic', 'admin'))
) ENGINE=InnoDB;

INSERT INTO regional_checkout_fees (country_code, fee_bps, source)
SELECT c.code, 300 + MOD(CRC32(c.code), 501), 'automatic'
FROM countries c
LEFT JOIN regional_checkout_fees f ON f.country_code = c.code
WHERE f.country_code IS NULL;

ALTER TABLE orders
  ADD COLUMN regional_checkout_fee_minor BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER buyer_service_fee_bps,
  ADD COLUMN regional_checkout_fee_bps SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER regional_checkout_fee_minor;
