-- Every order pays the same share of the published parcel price.
-- 2000 basis points is 20 percent. This is not a price for one order.

ALTER TABLE parcel_tariff
  ADD COLUMN share_bps SMALLINT UNSIGNED NOT NULL DEFAULT 2000;
