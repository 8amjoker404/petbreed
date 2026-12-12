-- Preserve listing origin and price basis in the order record at checkout.
ALTER TABLE order_items
  ADD COLUMN listing_origin VARCHAR(32) NULL AFTER item_type,
  ADD COLUMN price_basis VARCHAR(32) NULL AFTER listing_origin,
  ADD CONSTRAINT chk_order_item_listing_origin CHECK (listing_origin IS NULL OR listing_origin IN ('petlov', 'independent_seller')),
  ADD CONSTRAINT chk_order_item_price_basis CHECK (price_basis IS NULL OR price_basis IN ('seller_asking', 'platform_asking', 'market_reference'));
