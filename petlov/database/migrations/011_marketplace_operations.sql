-- Seller pause is reversible. Rejected listings can return to draft.
-- Vaccination notes are optional and stay separate from the health summary.

ALTER TABLE animal_listings DROP CHECK chk_listing_status;

ALTER TABLE animal_listings
  ADD CONSTRAINT chk_listing_status CHECK (status IN (
    'draft', 'pending_review', 'information_required', 'approved', 'published',
    'reserved', 'purchase_pending', 'handover_pending', 'transferred',
    'withdrawn', 'suspended', 'rejected', 'paused'
  ));

ALTER TABLE animal_listings
  ADD COLUMN vaccination_summary VARCHAR(2000) NULL AFTER health_summary;
