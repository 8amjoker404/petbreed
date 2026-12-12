ALTER TABLE orders ADD COLUMN care_package_id BIGINT UNSIGNED NULL,
 ADD CONSTRAINT fk_order_care_package FOREIGN KEY (care_package_id) REFERENCES customer_care_packages(id);
