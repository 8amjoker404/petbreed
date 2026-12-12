-- One parcel charge per order. The previous rates were per item, from USD 8 to USD 36.
-- Rows that still have that automatic amount become USD 6 to USD 18 for the whole order.
-- An administrator rate that no longer matches the old formula is left unchanged.

UPDATE shipping_rates
SET amount_minor = 600 + MOD(CRC32(country_code), 13) * 100
WHERE category_id IS NULL
  AND currency_code = 'USD'
  AND active = 1
  AND amount_minor = 800 + MOD(CRC32(country_code), 29) * 100;
