CREATE TABLE demonstration_sellers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind VARCHAR(40) NOT NULL,
  specialty VARCHAR(180) NOT NULL,
  city VARCHAR(80) NOT NULL,
  is_platform TINYINT(1) NOT NULL DEFAULT 0,
  demonstration_note VARCHAR(300) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_demo_seller_public (public_id),
  UNIQUE KEY uq_demo_seller_slug (slug)
) ENGINE=InnoDB;

ALTER TABLE animal_listings
  ADD COLUMN demonstration_seller_id BIGINT UNSIGNED NULL,
  ADD KEY idx_listing_demo_seller (demonstration_seller_id),
  ADD CONSTRAINT fk_listing_demo_seller FOREIGN KEY (demonstration_seller_id) REFERENCES demonstration_sellers (id);

ALTER TABLE products
  ADD COLUMN demonstration_seller_id BIGINT UNSIGNED NULL,
  ADD COLUMN model_name VARCHAR(120) NULL,
  ADD COLUMN dimensions_text VARCHAR(240) NULL,
  ADD COLUMN capacity_text VARCHAR(240) NULL,
  ADD COLUMN materials_text VARCHAR(240) NULL,
  ADD COLUMN package_contents VARCHAR(800) NULL,
  ADD COLUMN age_size_note VARCHAR(300) NULL,
  ADD COLUMN delivery_note VARCHAR(300) NULL,
  ADD COLUMN usage_note VARCHAR(800) NULL,
  ADD COLUMN is_kit TINYINT(1) NOT NULL DEFAULT 0,
  ADD KEY idx_product_demo_seller (demonstration_seller_id),
  ADD CONSTRAINT fk_product_demo_seller FOREIGN KEY (demonstration_seller_id) REFERENCES demonstration_sellers (id);

ALTER TABLE product_media
  ADD COLUMN source_url VARCHAR(500) NULL,
  ADD COLUMN license_name VARCHAR(120) NULL,
  ADD COLUMN license_url VARCHAR(300) NULL,
  ADD COLUMN author_name VARCHAR(240) NULL;

CREATE TABLE product_kit_components (
  kit_variant_id BIGINT UNSIGNED NOT NULL,
  component_variant_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (kit_variant_id, component_variant_id),
  CONSTRAINT fk_kit_variant FOREIGN KEY (kit_variant_id) REFERENCES product_variants (id),
  CONSTRAINT fk_kit_component FOREIGN KEY (component_variant_id) REFERENCES product_variants (id)
) ENGINE=InnoDB;
