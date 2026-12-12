-- Links a published listing back to the catalogue photograph it was created from.
-- Null for listings a seller creates themselves.

ALTER TABLE animal_listings
  ADD COLUMN catalogue_media_id BIGINT UNSIGNED NULL AFTER created_by,
  ADD UNIQUE KEY uq_listing_catalogue_media (catalogue_media_id),
  ADD CONSTRAINT fk_listing_catalogue_media FOREIGN KEY (catalogue_media_id) REFERENCES catalogue_media (id);
