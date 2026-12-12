-- Distinguish Petlov-managed catalogue listings from independent seller listings.
-- Prices are explicitly labelled by their origin; a market quotation is never inferred.
ALTER TABLE animal_listings
  ADD COLUMN price_basis VARCHAR(32) NOT NULL DEFAULT 'seller_asking' AFTER price_minor,
  ADD COLUMN market_quote_id BIGINT UNSIGNED NULL AFTER price_basis,
  ADD KEY idx_listing_market_quote (market_quote_id),
  ADD CONSTRAINT fk_listing_market_quote FOREIGN KEY (market_quote_id) REFERENCES market_quotations (id),
  ADD CONSTRAINT chk_listing_price_basis CHECK (price_basis IN ('seller_asking', 'platform_asking', 'market_reference'));

UPDATE animal_listings l
JOIN organizations o ON o.id = l.organization_id
SET l.price_basis = 'platform_asking'
WHERE o.slug = 'petlov' OR l.catalogue_media_id IS NOT NULL;
