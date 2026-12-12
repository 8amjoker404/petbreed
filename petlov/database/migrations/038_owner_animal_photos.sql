CREATE TABLE owner_animal_photos (
 animal_record_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 storage_key VARCHAR(255) NOT NULL,
 mime_type VARCHAR(80) NOT NULL,
 storage_driver VARCHAR(16) NOT NULL DEFAULT 'local',
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 PRIMARY KEY(animal_record_id,user_id),
 FOREIGN KEY(animal_record_id) REFERENCES animal_records(id),
 FOREIGN KEY(user_id) REFERENCES users(id)
);
