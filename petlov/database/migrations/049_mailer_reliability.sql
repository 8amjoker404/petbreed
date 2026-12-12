ALTER TABLE notification_outbox ADD COLUMN claimed_at DATETIME(3) NULL, ADD COLUMN sent_at DATETIME(3) NULL, ADD COLUMN provider_message_id VARCHAR(255) NULL;
ALTER TABLE notifications ADD COLUMN in_app_visible TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE owner_care_reminders ADD COLUMN email_offsets VARCHAR(100) NOT NULL DEFAULT '0', ADD COLUMN schedule_version INT UNSIGNED NOT NULL DEFAULT 0;
