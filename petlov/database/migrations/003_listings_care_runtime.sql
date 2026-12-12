-- Listing workflow, reservations, ownership transfer, and customer care packages.

CREATE TABLE animal_listing_media (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  listing_id BIGINT UNSIGNED NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  kind VARCHAR(16) NOT NULL DEFAULT 'photo',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_listing_media (listing_id, sort_order),
  CONSTRAINT fk_media_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT chk_media_kind CHECK (kind IN ('photo', 'video'))
) ENGINE=InnoDB;

CREATE TABLE listing_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  listing_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(40) NULL,
  to_status VARCHAR(40) NOT NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_listing_history (listing_id, created_at),
  CONSTRAINT fk_lsh_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id)
) ENGINE=InnoDB;

CREATE TABLE animal_reservations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  listing_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  active_listing_id BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_active_reservation (active_listing_id),
  KEY idx_reservation_user (user_id, status),
  CONSTRAINT fk_res_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT fk_res_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT chk_res_status CHECK (status IN ('active', 'expired', 'converted', 'cancelled'))
) ENGINE=InnoDB;

CREATE TABLE customer_care_packages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  listing_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_care_pkg_public (public_id),
  KEY idx_care_pkg_user (user_id, listing_id),
  CONSTRAINT fk_ccp_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_ccp_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT chk_ccp_status CHECK (status IN ('draft', 'ready', 'purchased', 'cancelled'))
) ENGINE=InnoDB;

CREATE TABLE customer_care_package_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  package_id BIGINT UNSIGNED NOT NULL,
  requirement_id INT UNSIGNED NOT NULL,
  product_variant_id BIGINT UNSIGNED NULL,
  decision VARCHAR(32) NOT NULL,
  evidence_note VARCHAR(1000) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pkg_requirement (package_id, requirement_id),
  CONSTRAINT fk_ccpi_pkg FOREIGN KEY (package_id) REFERENCES customer_care_packages (id),
  CONSTRAINT fk_ccpi_req FOREIGN KEY (requirement_id) REFERENCES care_requirements (id),
  CONSTRAINT chk_ccpi_decision CHECK (decision IN ('purchase', 'already_owned', 'unmet'))
) ENGINE=InnoDB;

CREATE TABLE animal_care_schedules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(32) NOT NULL,
  title VARCHAR(180) NOT NULL,
  instructions VARCHAR(2000) NOT NULL,
  cadence VARCHAR(32) NOT NULL,
  time_of_day TIME NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_schedule_animal (animal_record_id, active),
  CONSTRAINT fk_schedule_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id)
) ENGINE=InnoDB;

CREATE TABLE care_reminders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  schedule_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  due_at DATETIME(3) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  PRIMARY KEY (id),
  KEY idx_reminders_due (status, due_at),
  CONSTRAINT fk_reminder_schedule FOREIGN KEY (schedule_id) REFERENCES animal_care_schedules (id),
  CONSTRAINT fk_reminder_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT chk_reminder_status CHECK (status IN ('scheduled', 'sent', 'dismissed'))
) ENGINE=InnoDB;
