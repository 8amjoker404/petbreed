-- Professional services, adoption, messaging, notifications, and content.

CREATE TABLE provider_credentials (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(64) NOT NULL,
  title VARCHAR(180) NOT NULL,
  issuer VARCHAR(180) NULL,
  identifier VARCHAR(120) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  expires_on DATE NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_pc_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT chk_pc_status CHECK (status IN ('pending', 'verified', 'rejected', 'expired'))
) ENGINE=InnoDB;

CREATE TABLE service_offerings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  organization_id BIGINT UNSIGNED NOT NULL,
  capability VARCHAR(64) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description VARCHAR(4000) NOT NULL,
  price_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  duration_minutes INT UNSIGNED NOT NULL,
  country_code CHAR(2) NOT NULL,
  city VARCHAR(120) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_offering_public (public_id),
  KEY idx_offering_browse (active, capability, country_code),
  FULLTEXT KEY ft_offerings (title, description),
  CONSTRAINT fk_off_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_off_currency FOREIGN KEY (currency_code) REFERENCES currencies (code),
  CONSTRAINT fk_off_country FOREIGN KEY (country_code) REFERENCES countries (code)
) ENGINE=InnoDB;

CREATE TABLE provider_availability (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id BIGINT UNSIGNED NOT NULL,
  weekday TINYINT UNSIGNED NOT NULL,
  start_minute SMALLINT UNSIGNED NOT NULL,
  end_minute SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_avail_org (organization_id, weekday),
  CONSTRAINT fk_avail_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT chk_weekday CHECK (weekday BETWEEN 0 AND 6),
  CONSTRAINT chk_minutes CHECK (start_minute < end_minute AND end_minute <= 1440)
) ENGINE=InnoDB;

CREATE TABLE service_bookings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  offering_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  animal_record_id BIGINT UNSIGNED NULL,
  starts_at DATETIME(3) NOT NULL,
  ends_at DATETIME(3) NOT NULL,
  status VARCHAR(32) NOT NULL,
  price_minor BIGINT NOT NULL,
  currency_code CHAR(3) NOT NULL,
  order_item_id BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_booking_public (public_id),
  KEY idx_booking_window (offering_id, starts_at, ends_at),
  CONSTRAINT fk_book_offering FOREIGN KEY (offering_id) REFERENCES service_offerings (id),
  CONSTRAINT fk_book_customer FOREIGN KEY (customer_id) REFERENCES users (id),
  CONSTRAINT fk_book_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_book_item FOREIGN KEY (order_item_id) REFERENCES order_items (id),
  CONSTRAINT chk_booking_status CHECK (status IN (
    'requested', 'confirmed', 'completed', 'cancelled', 'disputed', 'rescheduled'
  ))
) ENGINE=InnoDB;

CREATE TABLE booking_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_bsh_booking FOREIGN KEY (booking_id) REFERENCES service_bookings (id)
) ENGINE=InnoDB;

CREATE TABLE transport_bookings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  listing_id BIGINT UNSIGNED NOT NULL,
  provider_organization_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL,
  origin_country CHAR(2) NOT NULL,
  destination_country CHAR(2) NOT NULL,
  notes VARCHAR(2000) NULL,
  health_documents_ok TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_transport_public (public_id),
  CONSTRAINT fk_tb_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT fk_tb_provider FOREIGN KEY (provider_organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_tb_customer FOREIGN KEY (customer_id) REFERENCES users (id),
  CONSTRAINT chk_tb_status CHECK (status IN ('requested', 'approved', 'in_transit', 'completed', 'incident', 'cancelled', 'blocked'))
) ENGINE=InnoDB;

CREATE TABLE adoption_applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  listing_id BIGINT UNSIGNED NOT NULL,
  applicant_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  questionnaire JSON NOT NULL,
  review_notes VARCHAR(2000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_adoption_public (public_id),
  KEY idx_adoption_listing (listing_id, status),
  CONSTRAINT fk_ad_listing FOREIGN KEY (listing_id) REFERENCES animal_listings (id),
  CONSTRAINT fk_ad_user FOREIGN KEY (applicant_id) REFERENCES users (id),
  CONSTRAINT chk_ad_status CHECK (status IN (
    'submitted', 'in_review', 'visit_approved', 'approved', 'declined', 'withdrawn', 'completed'
  ))
) ENGINE=InnoDB;

CREATE TABLE adoption_agreements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  storage_key VARCHAR(255) NULL,
  accepted_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_agreement_app (application_id),
  CONSTRAINT fk_ag_app FOREIGN KEY (application_id) REFERENCES adoption_applications (id)
) ENGINE=InnoDB;

CREATE TABLE conversations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  subject VARCHAR(180) NOT NULL,
  context_type VARCHAR(32) NULL,
  context_id VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_convo_public (public_id)
) ENGINE=InnoDB;

CREATE TABLE conversation_participants (
  conversation_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  last_read_message_id BIGINT UNSIGNED NULL,
  blocked TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, user_id),
  CONSTRAINT fk_cp_convo FOREIGN KEY (conversation_id) REFERENCES conversations (id),
  CONSTRAINT fk_cp_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender_id BIGINT UNSIGNED NOT NULL,
  body VARCHAR(4000) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_messages_convo (conversation_id, id),
  CONSTRAINT fk_msg_convo FOREIGN KEY (conversation_id) REFERENCES conversations (id),
  CONSTRAINT fk_msg_sender FOREIGN KEY (sender_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE message_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  message_id BIGINT UNSIGNED NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  scan_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  PRIMARY KEY (id),
  CONSTRAINT fk_ma_msg FOREIGN KEY (message_id) REFERENCES messages (id)
) ENGINE=InnoDB;

CREATE TABLE message_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  message_id BIGINT UNSIGNED NOT NULL,
  reporter_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_mr_msg FOREIGN KEY (message_id) REFERENCES messages (id),
  CONSTRAINT fk_mr_user FOREIGN KEY (reporter_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(64) NOT NULL,
  title VARCHAR(180) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  read_at DATETIME(3) NULL,
  data_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_notifications_user (user_id, read_at, id),
  CONSTRAINT fk_note_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE notification_preferences (
  user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(64) NOT NULL,
  in_app TINYINT(1) NOT NULL DEFAULT 1,
  email TINYINT(1) NOT NULL DEFAULT 1,
  push TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind),
  CONSTRAINT fk_np_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE notification_outbox (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  notification_id BIGINT UNSIGNED NOT NULL,
  channel VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_error VARCHAR(255) NULL,
  dedupe_key VARCHAR(160) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_outbox_dedupe (dedupe_key),
  KEY idx_outbox_due (status, next_attempt_at),
  CONSTRAINT fk_outbox_note FOREIGN KEY (notification_id) REFERENCES notifications (id),
  CONSTRAINT chk_outbox_channel CHECK (channel IN ('email', 'push')),
  CONSTRAINT chk_outbox_status CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped'))
) ENGINE=InnoDB;

CREATE TABLE email_templates (
  code VARCHAR(80) NOT NULL,
  locale VARCHAR(16) NOT NULL,
  subject VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (code, locale)
) ENGINE=InnoDB;

CREATE TABLE push_subscriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  endpoint VARCHAR(500) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth_secret VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_push_endpoint (endpoint),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE support_tickets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  subject VARCHAR(180) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  priority VARCHAR(16) NOT NULL DEFAULT 'normal',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ticket_public (public_id),
  KEY idx_tickets_status (status, updated_at),
  CONSTRAINT fk_ticket_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT chk_ticket_status CHECK (status IN ('open', 'pending', 'resolved', 'closed'))
) ENGINE=InnoDB;

CREATE TABLE support_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ticket_id BIGINT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NOT NULL,
  body VARCHAR(4000) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_sm_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets (id),
  CONSTRAINT fk_sm_author FOREIGN KEY (author_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE moderation_cases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subject_type VARCHAR(64) NOT NULL,
  subject_id VARCHAR(64) NOT NULL,
  reason VARCHAR(80) NOT NULL,
  details VARCHAR(2000) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  reporter_id BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_moderation_open (status, created_at),
  CONSTRAINT fk_mod_reporter FOREIGN KEY (reporter_id) REFERENCES users (id),
  CONSTRAINT chk_mod_status CHECK (status IN ('open', 'actioned', 'dismissed'))
) ENGINE=InnoDB;

CREATE TABLE content_pages (
  slug VARCHAR(80) NOT NULL,
  locale VARCHAR(16) NOT NULL,
  title VARCHAR(180) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (slug, locale)
) ENGINE=InnoDB;

CREATE TABLE care_guides (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(80) NOT NULL,
  locale VARCHAR(16) NOT NULL,
  species_id SMALLINT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  published TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_guide (slug, locale),
  CONSTRAINT fk_guide_species FOREIGN KEY (species_id) REFERENCES animal_species (id)
) ENGINE=InnoDB;

CREATE TABLE ai_usage_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NULL,
  model VARCHAR(80) NOT NULL,
  prompt_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  completion_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_ai_user_day (user_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE recent_searches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  query_text VARCHAR(180) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_recent_search (user_id, id),
  CONSTRAINT fk_rs_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;
