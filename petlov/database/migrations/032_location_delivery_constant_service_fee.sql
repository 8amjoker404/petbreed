-- One service fee for every order. Delivery rates differ by country.
-- Existing non-default delivery rates are left unchanged.
-- Placed orders keep the service fee already stored on the order.

CREATE TABLE IF NOT EXISTS platform_service_fee (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  fee_bps SMALLINT UNSIGNED NOT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'automatic',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CHECK (id = 1),
  CHECK (fee_bps BETWEEN 300 AND 800),
  CHECK (source IN ('automatic', 'admin'))
) ENGINE=InnoDB;

INSERT IGNORE INTO platform_service_fee (id, fee_bps, source) VALUES (1, 500, 'automatic');

UPDATE shipping_rates
SET amount_minor = 800 + MOD(CRC32(country_code), 29) * 100
WHERE category_id IS NULL
  AND currency_code = 'USD'
  AND active = 1
  AND amount_minor = 1200;
