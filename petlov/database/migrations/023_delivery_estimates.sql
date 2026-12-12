ALTER TABLE shipments
 ADD COLUMN estimated_delivery_start DATE NULL,
 ADD COLUMN estimated_delivery_end DATE NULL,
 ADD COLUMN delivered_at DATETIME(3) NULL;
