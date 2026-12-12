CREATE TABLE checkout_pricing_settings (
 id TINYINT UNSIGNED PRIMARY KEY,
 service_fee_bps SMALLINT UNSIGNED NOT NULL,
 CHECK (service_fee_bps BETWEEN 300 AND 800)
);
INSERT INTO checkout_pricing_settings VALUES (1,300);
ALTER TABLE orders ADD COLUMN buyer_service_fee_minor BIGINT UNSIGNED NOT NULL DEFAULT 0,
 ADD COLUMN buyer_service_fee_bps SMALLINT UNSIGNED NOT NULL DEFAULT 0;
CREATE TABLE animal_delivery_tracking (
 order_id BIGINT UNSIGNED PRIMARY KEY,
 status VARCHAR(20) NOT NULL DEFAULT 'preparing',
 estimated_start DATE NULL,
 estimated_end DATE NULL,
 carrier VARCHAR(120) NULL,
 tracking_reference VARCHAR(120) NULL,
 delivered_at DATETIME(3) NULL,
 FOREIGN KEY (order_id) REFERENCES orders(id),
 CHECK (status IN ('preparing','in_transit','delivered'))
);
ALTER TABLE animal_delivery_routes ADD COLUMN arrangement_reference VARCHAR(255) NULL;
