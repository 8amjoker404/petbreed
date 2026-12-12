ALTER TABLE animal_records
  ADD COLUMN weight_milligrams INT UNSIGNED NULL AFTER weight_grams,
  ADD COLUMN weight_source VARCHAR(16) NOT NULL DEFAULT 'profile' AFTER weight_milligrams;

UPDATE animal_records
  SET weight_milligrams = weight_grams * 1000
  WHERE weight_grams IS NOT NULL AND weight_milligrams IS NULL;

ALTER TABLE animal_health_records
  ADD COLUMN public_id CHAR(36) NULL AFTER id,
  ADD COLUMN kind VARCHAR(32) NOT NULL DEFAULT 'observation' AFTER animal_record_id,
  ADD COLUMN follow_up_on DATE NULL AFTER details,
  ADD COLUMN vet_name VARCHAR(160) NULL AFTER follow_up_on,
  ADD COLUMN vet_contact VARCHAR(255) NULL AFTER vet_name,
  ADD UNIQUE KEY uq_health_public (public_id);

ALTER TABLE animal_vaccinations
  ADD COLUMN public_id CHAR(36) NULL AFTER id,
  ADD COLUMN notes VARCHAR(1000) NULL AFTER next_due_on,
  ADD UNIQUE KEY uq_vax_public (public_id);

ALTER TABLE animal_documents
  ADD COLUMN public_id CHAR(36) NULL AFTER id,
  ADD COLUMN mime_type VARCHAR(80) NULL AFTER original_name,
  ADD COLUMN storage_driver VARCHAR(16) NOT NULL DEFAULT 'local' AFTER mime_type,
  ADD COLUMN notes VARCHAR(500) NULL AFTER storage_driver,
  ADD UNIQUE KEY uq_doc_public (public_id);

ALTER TABLE animal_weight_records
  ADD COLUMN public_id CHAR(36) NULL AFTER id,
  ADD COLUMN weight_milligrams INT UNSIGNED NULL AFTER weight_grams,
  ADD COLUMN notes VARCHAR(1000) NULL AFTER weight_milligrams,
  ADD UNIQUE KEY uq_weight_public (public_id);

UPDATE animal_weight_records
  SET weight_milligrams = weight_grams * 1000
  WHERE weight_milligrams IS NULL;

UPDATE animal_health_records SET public_id = UUID() WHERE public_id IS NULL;
UPDATE animal_vaccinations SET public_id = UUID() WHERE public_id IS NULL;
UPDATE animal_documents SET public_id = UUID() WHERE public_id IS NULL;
UPDATE animal_weight_records SET public_id = UUID() WHERE public_id IS NULL;

CREATE TABLE animal_milestones (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  author_user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  noted_on DATE NOT NULL,
  notes VARCHAR(1000) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_milestone_public (public_id),
  KEY idx_milestone_animal (animal_record_id, author_user_id, noted_on),
  CONSTRAINT fk_milestone_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_milestone_author FOREIGN KEY (author_user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE care_tasks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  description VARCHAR(1000) NULL,
  category VARCHAR(32) NOT NULL,
  scheduled_time TIME NOT NULL,
  start_on DATE NOT NULL,
  recurrence VARCHAR(16) NOT NULL,
  interval_days SMALLINT UNSIGNED NULL,
  weekdays VARCHAR(32) NULL,
  end_on DATE NULL,
  notes VARCHAR(1000) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  timezone VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_care_task_public (public_id),
  KEY idx_care_task_owner (animal_record_id, owner_user_id, status),
  CONSTRAINT fk_care_task_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_care_task_owner FOREIGN KEY (owner_user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE care_task_completions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  task_id BIGINT UNSIGNED NOT NULL,
  occurrence_on DATE NOT NULL,
  completed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  note VARCHAR(500) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_task_occurrence (task_id, occurrence_on),
  CONSTRAINT fk_completion_task FOREIGN KEY (task_id) REFERENCES care_tasks (id)
) ENGINE=InnoDB;

CREATE TABLE owner_care_reminders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(32) NOT NULL,
  title VARCHAR(180) NOT NULL,
  notes VARCHAR(1000) NULL,
  timezone VARCHAR(64) NOT NULL,
  next_fire_at DATETIME(3) NOT NULL,
  recurrence VARCHAR(16) NOT NULL DEFAULT 'once',
  interval_days SMALLINT UNSIGNED NULL,
  notify_in_app TINYINT(1) NOT NULL DEFAULT 1,
  notify_email TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  snoozed_until DATETIME(3) NULL,
  last_fired_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_reminder_public (public_id),
  KEY idx_reminder_due (status, next_fire_at),
  CONSTRAINT fk_owner_reminder_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_owner_reminder_owner FOREIGN KEY (owner_user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE owner_care_reminder_fires (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reminder_id BIGINT UNSIGNED NOT NULL,
  dedupe_key VARCHAR(160) NOT NULL,
  scheduled_for DATETIME(3) NOT NULL,
  notification_id BIGINT UNSIGNED NULL,
  status VARCHAR(16) NOT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  last_error VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_reminder_fire (dedupe_key),
  CONSTRAINT fk_owner_fire_reminder FOREIGN KEY (reminder_id) REFERENCES owner_care_reminders (id)
) ENGINE=InnoDB;

CREATE TABLE animal_activity (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(40) NOT NULL,
  summary VARCHAR(255) NOT NULL,
  detail_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_activity_animal (animal_record_id, actor_user_id, id),
  CONSTRAINT fk_activity_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_activity_actor FOREIGN KEY (actor_user_id) REFERENCES users (id)
) ENGINE=InnoDB;
