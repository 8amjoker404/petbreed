ALTER TABLE products ADD COLUMN is_sample TINYINT(1) NOT NULL DEFAULT 0;
CREATE TABLE care_requirement_products (
 requirement_id INT UNSIGNED NOT NULL,
 product_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(requirement_id,product_id),
 FOREIGN KEY(requirement_id) REFERENCES care_requirements(id),
 FOREIGN KEY(product_id) REFERENCES products(id)
) ENGINE=InnoDB;
