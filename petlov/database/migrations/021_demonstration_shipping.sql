-- Demonstration flat parcel rate for sandbox supply checkout.
-- USD 12.00 per shipped unit sits in the published range of a small USPS
-- Ground Advantage parcel. It is not a carrier quotation for a specific item.

INSERT INTO shipping_rates (country_code, category_id, amount_minor, currency_code, active)
SELECT c.code, NULL, 1200, 'USD', 1
FROM countries c
WHERE NOT EXISTS (
  SELECT 1 FROM shipping_rates s
  WHERE s.country_code = c.code AND s.category_id IS NULL AND s.active = 1
);
