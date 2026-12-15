CREATE TABLE IF NOT EXISTS pet_fundraisers (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  title VARCHAR(150) NOT NULL,
  story TEXT NOT NULL,
  photo VARCHAR(700) NOT NULL,
  goal_minor BIGINT UNSIGNED NOT NULL,
  status ENUM('draft','active','closed') NOT NULL DEFAULT 'draft',
  demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pet_donations (
  order_id BIGINT UNSIGNED PRIMARY KEY,
  fundraiser_id CHAR(36) NOT NULL,
  request_id CHAR(36) NOT NULL UNIQUE,
  donor_name VARCHAR(100) NOT NULL,
  message VARCHAR(500) NOT NULL DEFAULT '',
  sandbox BOOLEAN NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (fundraiser_id) REFERENCES pet_fundraisers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO pet_fundraisers (id,name,title,story,photo,goal_minor,status,demo) VALUES
('maple','Maple','Help Maple walk comfortably','Maple loves exploring the park. Her care plan includes a knee assessment, physiotherapy sessions and follow-up visits to help her get back on her paws.','/media/catalogue/golden-retriever-1.jpg',180000,'active',1),
('luna','Luna','Dental care for Luna','Luna has been struggling with mealtimes. Her fundraiser covers a dental exam, treatment and soft food while she recovers.','/media/catalogue/british-shorthair-1.jpg',85000,'active',1),
('ollie','Ollie','Give Ollie a healthy start','Ollie is settling into foster care. Help cover his wellness check, vaccinations and the first month of nutritious meals.','/media/catalogue/beagle-1.jpg',60000,'active',1)
ON DUPLICATE KEY UPDATE id=VALUES(id);
