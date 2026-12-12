-- Product catalog, inventory, carts, and orders.

CREATE TABLE products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  slug VARCHAR(180) NOT NULL,
  organization_id BIGINT UNSIGNED NOT NULL,
  category_id SMALLINT UNSIGNED NOT NULL,
  brand VARCHAR(120) NULL,
  name VARCHAR(180) NOT NULL,
  description VARCHAR(8000) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  currency_code CHAR(3) NOT NULL,
  shipping_required TINYINT(1) NOT NULL DEFAULT 1,
  regulated_class VARCHAR(32) NOT NULL DEFAULT 'none',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_public (public_id),
  UNIQUE KEY uq_product_slug (slug),
  KEY idx_product_browse (status, category_id),
  FULLTEXT KEY ft_products (name, description, brand),
  CONSTRAINT fk_product_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_product_category FOREIGN KEY (category_id) REFERENCES product_categories (id),
  CONSTRAINT fk_product_currency FOREIGN KEY (currency_code) REFERENCES currencies (code),
  CONSTRAINT chk_product_status CHECK (status IN ('draft', 'published', 'suspended', 'archived')),
  CONSTRAINT chk_product_reg CHECK (regulated_class IN ('none', 'restricted', 'veterinary_medicine'))
) ENGINE=InnoDB;

CREATE TABLE product_variants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64) NOT NULL,
  name VARCHAR(160) NOT NULL,
  price_minor BIGINT NOT NULL,
  compare_at_minor BIGINT NULL,
  weight_grams INT UNSIGNED NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  PRIMARY KEY (id),
  UNIQUE KEY uq_variant_sku (sku),
  KEY idx_variant_product (product_id),
  CONSTRAINT fk_variant_product FOREIGN KEY (product_id) REFERENCES products (id),
  CONSTRAINT chk_variant_status CHECK (status IN ('active', 'inactive'))
) ENGINE=InnoDB;

CREATE TABLE product_media (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  CONSTRAINT fk_pm_product FOREIGN KEY (product_id) REFERENCES products (id)
) ENGINE=InnoDB;

CREATE TABLE product_species_compatibility (
  product_id BIGINT UNSIGNED NOT NULL,
  species_id SMALLINT UNSIGNED NOT NULL,
  life_stage VARCHAR(32) NOT NULL DEFAULT 'all',
  min_weight_grams INT UNSIGNED NULL,
  max_weight_grams INT UNSIGNED NULL,
  PRIMARY KEY (product_id, species_id),
  CONSTRAINT fk_psc_product FOREIGN KEY (product_id) REFERENCES products (id),
  CONSTRAINT fk_psc_species FOREIGN KEY (species_id) REFERENCES animal_species (id)
) ENGINE=InnoDB;

CREATE TABLE warehouses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  country_code CHAR(2) NOT NULL,
  city VARCHAR(120) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_wh_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_wh_country FOREIGN KEY (country_code) REFERENCES countries (code)
) ENGINE=InnoDB;

CREATE TABLE inventory (
  variant_id BIGINT UNSIGNED NOT NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  quantity INT NOT NULL DEFAULT 0,
  reserved INT NOT NULL DEFAULT 0,
  PRIMARY KEY (variant_id, warehouse_id),
  CONSTRAINT fk_inv_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id),
  CONSTRAINT fk_inv_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses (id),
  CONSTRAINT chk_inv_nonneg CHECK (quantity >= 0 AND reserved >= 0 AND reserved <= quantity)
) ENGINE=InnoDB;

CREATE TABLE inventory_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  variant_id BIGINT UNSIGNED NOT NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  delta INT NOT NULL,
  reason VARCHAR(64) NOT NULL,
  reference_type VARCHAR(64) NULL,
  reference_id VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_inv_move (variant_id, created_at),
  CONSTRAINT fk_im_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id)
) ENGINE=InnoDB;

CREATE TABLE carts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  currency_code CHAR(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_cart_user (user_id),
  CONSTRAINT fk_cart_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_cart_currency FOREIGN KEY (currency_code) REFERENCES currencies (code)
) ENGINE=InnoDB;

CREATE TABLE cart_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  cart_id BIGINT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  listing_id BIGINT UNSIGNED NULL,
  requirement_id INT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cart_variant (cart_id, variant_id, requirement_id),
  CONSTRAINT fk_ci_cart FOREIGN KEY (cart_id) REFERENCES carts (id),
  CONSTRAINT fk_ci_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id),
  CONSTRAINT fk_ci_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT fk_ci_req FOREIGN KEY (requirement_id) REFERENCES care_requirements (id)
) ENGINE=InnoDB;

CREATE TABLE wishlists (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL DEFAULT 'Saved',
  PRIMARY KEY (id),
  KEY idx_wish_user (user_id),
  CONSTRAINT fk_wish_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE wishlist_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  wishlist_id BIGINT UNSIGNED NOT NULL,
  item_type VARCHAR(16) NOT NULL,
  product_id BIGINT UNSIGNED NULL,
  listing_id BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_wi_list (wishlist_id),
  CONSTRAINT fk_wi_list FOREIGN KEY (wishlist_id) REFERENCES wishlists (id),
  CONSTRAINT fk_wi_product FOREIGN KEY (product_id) REFERENCES products (id),
  CONSTRAINT fk_wi_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT chk_wi_type CHECK (item_type IN ('product', 'animal'))
) ENGINE=InnoDB;

CREATE TABLE saved_searches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  query_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_ss_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE product_comparisons (
  user_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, product_id),
  CONSTRAINT fk_cmp_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_cmp_product FOREIGN KEY (product_id) REFERENCES products (id)
) ENGINE=InnoDB;

CREATE TABLE coupons (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(40) NOT NULL,
  percent_bps INT UNSIGNED NULL,
  amount_minor BIGINT NULL,
  currency_code CHAR(3) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  expires_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_coupon_code (code),
  CONSTRAINT fk_coupon_currency FOREIGN KEY (currency_code) REFERENCES currencies (code)
) ENGINE=InnoDB;

CREATE TABLE shipping_rates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  country_code CHAR(2) NOT NULL,
  category_id SMALLINT UNSIGNED NULL,
  amount_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_ship_country (country_code, category_id),
  CONSTRAINT fk_ship_country FOREIGN KEY (country_code) REFERENCES countries (code),
  CONSTRAINT fk_ship_category FOREIGN KEY (category_id) REFERENCES product_categories (id),
  CONSTRAINT fk_ship_currency FOREIGN KEY (currency_code) REFERENCES currencies (code)
) ENGINE=InnoDB;

CREATE TABLE regional_tax_rules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  country_code CHAR(2) NOT NULL,
  transaction_category VARCHAR(32) NOT NULL,
  rate_bps INT UNSIGNED NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tax_rule (country_code, transaction_category),
  CONSTRAINT fk_tax_country FOREIGN KEY (country_code) REFERENCES countries (code)
) ENGINE=InnoDB;

CREATE TABLE orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  currency_code CHAR(3) NOT NULL,
  country_code CHAR(2) NOT NULL,
  subtotal_minor BIGINT NOT NULL,
  shipping_minor BIGINT NOT NULL DEFAULT 0,
  tax_minor BIGINT NOT NULL DEFAULT 0,
  fee_minor BIGINT NOT NULL DEFAULT 0,
  discount_minor BIGINT NOT NULL DEFAULT 0,
  total_minor BIGINT NOT NULL,
  coupon_id BIGINT UNSIGNED NULL,
  shipping_address JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_order_public (public_id),
  KEY idx_orders_user (user_id, created_at),
  CONSTRAINT fk_order_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_order_currency FOREIGN KEY (currency_code) REFERENCES currencies (code),
  CONSTRAINT fk_order_country FOREIGN KEY (country_code) REFERENCES countries (code),
  CONSTRAINT fk_order_coupon FOREIGN KEY (coupon_id) REFERENCES coupons (id),
  CONSTRAINT chk_order_status CHECK (status IN (
    'pending_payment', 'payment_review', 'paid', 'partially_fulfilled',
    'fulfilled', 'cancelled', 'refunded', 'partially_refunded'
  ))
) ENGINE=InnoDB;

CREATE TABLE seller_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  organization_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  subtotal_minor BIGINT NOT NULL,
  shipping_minor BIGINT NOT NULL DEFAULT 0,
  fee_minor BIGINT NOT NULL DEFAULT 0,
  total_minor BIGINT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_seller_orders (organization_id, status),
  CONSTRAINT fk_so_order FOREIGN KEY (order_id) REFERENCES orders (id),
  CONSTRAINT fk_so_org FOREIGN KEY (organization_id) REFERENCES organizations (id)
) ENGINE=InnoDB;

CREATE TABLE order_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  seller_order_id BIGINT UNSIGNED NOT NULL,
  item_type VARCHAR(16) NOT NULL,
  variant_id BIGINT UNSIGNED NULL,
  listing_id BIGINT UNSIGNED NULL,
  title VARCHAR(255) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  requirement_id INT UNSIGNED NULL,
  fulfillment_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  PRIMARY KEY (id),
  KEY idx_oi_order (order_id),
  CONSTRAINT fk_oi_order FOREIGN KEY (order_id) REFERENCES orders (id),
  CONSTRAINT fk_oi_seller FOREIGN KEY (seller_order_id) REFERENCES seller_orders (id),
  CONSTRAINT fk_oi_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id),
  CONSTRAINT fk_oi_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT fk_oi_req FOREIGN KEY (requirement_id) REFERENCES care_requirements (id),
  CONSTRAINT chk_oi_type CHECK (item_type IN ('product', 'animal', 'service')),
  CONSTRAINT chk_oi_fulfill CHECK (fulfillment_status IN ('pending', 'shipped', 'delivered', 'handover', 'cancelled', 'refunded'))
) ENGINE=InnoDB;

CREATE TABLE order_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_osh_order FOREIGN KEY (order_id) REFERENCES orders (id)
) ENGINE=InnoDB;

CREATE TABLE shipments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  seller_order_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'preparing',
  carrier VARCHAR(80) NULL,
  tracking_number VARCHAR(120) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_ship_so FOREIGN KEY (seller_order_id) REFERENCES seller_orders (id),
  CONSTRAINT chk_shipment_status CHECK (status IN ('preparing', 'shipped', 'delivered', 'exception'))
) ENGINE=InnoDB;

CREATE TABLE shipment_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  shipment_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_se_shipment FOREIGN KEY (shipment_id) REFERENCES shipments (id)
) ENGINE=InnoDB;

CREATE TABLE returns (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_item_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'requested',
  reason VARCHAR(500) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_return_item FOREIGN KEY (order_item_id) REFERENCES order_items (id),
  CONSTRAINT chk_return_status CHECK (status IN ('requested', 'approved', 'rejected', 'received', 'refunded'))
) ENGINE=InnoDB;

CREATE TABLE reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  body VARCHAR(2000) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'published',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_review_item (order_item_id),
  CONSTRAINT fk_review_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_review_product FOREIGN KEY (product_id) REFERENCES products (id),
  CONSTRAINT fk_review_item FOREIGN KEY (order_item_id) REFERENCES order_items (id),
  CONSTRAINT chk_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE animal_transfers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  listing_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  from_user_id BIGINT UNSIGNED NOT NULL,
  to_user_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  seller_confirmed_at DATETIME(3) NULL,
  buyer_confirmed_at DATETIME(3) NULL,
  completed_at DATETIME(3) NULL,
  cancellation_reason VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_transfer_order_animal (order_id, animal_record_id),
  CONSTRAINT fk_tr_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_tr_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT fk_tr_order FOREIGN KEY (order_id) REFERENCES orders (id),
  CONSTRAINT chk_tr_status CHECK (status IN ('awaiting_handover', 'completed', 'cancelled', 'rejected'))
) ENGINE=InnoDB;

ALTER TABLE customer_care_package_items
  ADD CONSTRAINT fk_ccpi_variant FOREIGN KEY (product_variant_id) REFERENCES product_variants (id);
