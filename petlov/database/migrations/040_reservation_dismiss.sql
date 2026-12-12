ALTER TABLE animal_reservations
  ADD COLUMN dismissed_at DATETIME(3) NULL AFTER created_at;
