-- Flat USD 12.00 parcel rate for every country that does not already have one.
-- Existing rates are left unchanged.

INSERT INTO shipping_rates (country_code, category_id, amount_minor, currency_code, active)
SELECT c.code, NULL, 1200, 'USD', 1
FROM countries c
WHERE NOT EXISTS (
  SELECT 1 FROM shipping_rates s
  WHERE s.country_code = c.code
    AND s.category_id IS NULL
    AND s.currency_code = 'USD'
    AND s.active = 1
    AND s.amount_minor >= 0
);
