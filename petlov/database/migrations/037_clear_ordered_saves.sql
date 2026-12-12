-- A save leaves the buyer's list once that buyer has ordered the same animal or supply.
-- Cancelled and fully refunded orders do not count.

DELETE wi FROM wishlist_items wi
JOIN wishlists w ON w.id = wi.wishlist_id
JOIN order_items oi ON oi.listing_id = wi.listing_id AND oi.item_type = 'animal'
JOIN orders o ON o.id = oi.order_id AND o.user_id = w.user_id
WHERE wi.item_type = 'animal'
  AND o.status NOT IN ('cancelled', 'refunded');

DELETE wi FROM wishlist_items wi
JOIN wishlists w ON w.id = wi.wishlist_id
JOIN product_variants v ON v.product_id = wi.product_id
JOIN order_items oi ON oi.variant_id = v.id AND oi.item_type = 'product'
JOIN orders o ON o.id = oi.order_id AND o.user_id = w.user_id
WHERE wi.item_type = 'product'
  AND o.status NOT IN ('cancelled', 'refunded');
