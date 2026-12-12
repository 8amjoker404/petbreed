-- Animal taxonomy, listings, passports, and care rules.

CREATE TABLE animal_categories (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_animal_category_slug (slug)
) ENGINE=InnoDB;

CREATE TABLE animal_species (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id SMALLINT UNSIGNED NOT NULL,
  slug VARCHAR(80) NOT NULL,
  common_name VARCHAR(120) NOT NULL,
  scientific_name VARCHAR(160) NULL,
  commerce_status VARCHAR(32) NOT NULL DEFAULT 'permitted',
  min_transfer_age_days SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  microchip_policy VARCHAR(32) NOT NULL DEFAULT 'optional',
  care_summary VARCHAR(2000) NOT NULL,
  housing_summary VARCHAR(2000) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_species_slug (slug),
  KEY idx_species_category (category_id),
  CONSTRAINT fk_species_category FOREIGN KEY (category_id) REFERENCES animal_categories (id),
  CONSTRAINT chk_species_commerce CHECK (commerce_status IN ('permitted', 'restricted', 'prohibited')),
  CONSTRAINT chk_microchip_policy CHECK (microchip_policy IN ('optional', 'recommended', 'required_for_transfer'))
) ENGINE=InnoDB;

CREATE TABLE animal_breeds (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  species_id SMALLINT UNSIGNED NOT NULL,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(1000) NULL,
  adult_size VARCHAR(32) NOT NULL DEFAULT 'varies',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_breed (species_id, slug),
  CONSTRAINT fk_breed_species FOREIGN KEY (species_id) REFERENCES animal_species (id),
  CONSTRAINT chk_adult_size CHECK (adult_size IN ('small', 'medium', 'large', 'giant', 'varies'))
) ENGINE=InnoDB;

CREATE TABLE species_attributes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  species_id SMALLINT UNSIGNED NOT NULL,
  code VARCHAR(80) NOT NULL,
  label VARCHAR(120) NOT NULL,
  data_type VARCHAR(32) NOT NULL,
  required_on_listing TINYINT(1) NOT NULL DEFAULT 0,
  options_json JSON NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_species_attribute (species_id, code),
  CONSTRAINT fk_attr_species FOREIGN KEY (species_id) REFERENCES animal_species (id)
) ENGINE=InnoDB;

CREATE TABLE species_regional_rules (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  species_id SMALLINT UNSIGNED NOT NULL,
  country_code CHAR(2) NOT NULL,
  status VARCHAR(32) NOT NULL,
  notes VARCHAR(500) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_species_region (species_id, country_code),
  CONSTRAINT fk_srr_species FOREIGN KEY (species_id) REFERENCES animal_species (id),
  CONSTRAINT fk_srr_country FOREIGN KEY (country_code) REFERENCES countries (code),
  CONSTRAINT chk_srr_status CHECK (status IN ('allowed', 'restricted', 'prohibited'))
) ENGINE=InnoDB;

CREATE TABLE compliance_rules (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(80) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description VARCHAR(2000) NOT NULL,
  species_id SMALLINT UNSIGNED NULL,
  country_code CHAR(2) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_compliance_code (code),
  CONSTRAINT fk_compliance_species FOREIGN KEY (species_id) REFERENCES animal_species (id),
  CONSTRAINT fk_compliance_country FOREIGN KEY (country_code) REFERENCES countries (code)
) ENGINE=InnoDB;

CREATE TABLE animal_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  species_id SMALLINT UNSIGNED NOT NULL,
  breed_id INT UNSIGNED NULL,
  name VARCHAR(120) NOT NULL,
  sex VARCHAR(16) NOT NULL,
  date_of_birth DATE NULL,
  color VARCHAR(80) NULL,
  temperament VARCHAR(255) NULL,
  weight_grams INT UNSIGNED NULL,
  size_label VARCHAR(80) NULL,
  microchip VARCHAR(64) NULL,
  dietary_notes VARCHAR(1000) NULL,
  special_care VARCHAR(1000) NULL,
  emergency_contact VARCHAR(255) NULL,
  insurance_notes VARCHAR(500) NULL,
  attribute_values JSON NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_animal_public (public_id),
  KEY idx_animal_species (species_id),
  CONSTRAINT fk_animal_species FOREIGN KEY (species_id) REFERENCES animal_species (id),
  CONSTRAINT fk_animal_breed FOREIGN KEY (breed_id) REFERENCES animal_breeds (id),
  CONSTRAINT fk_animal_creator FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT chk_animal_sex CHECK (sex IN ('female', 'male', 'unknown'))
) ENGINE=InnoDB;

CREATE TABLE animal_owners (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  organization_id BIGINT UNSIGNED NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 1,
  current_marker BIGINT UNSIGNED NULL,
  acquired_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  released_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_animal_current_owner (current_marker),
  KEY idx_owner_user (user_id, is_current),
  CONSTRAINT fk_owner_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_owner_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_owner_org FOREIGN KEY (organization_id) REFERENCES organizations (id)
) ENGINE=InnoDB;

CREATE TABLE animal_ownership_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  from_user_id BIGINT UNSIGNED NULL,
  to_user_id BIGINT UNSIGNED NOT NULL,
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_ownership_history (animal_record_id, created_at),
  CONSTRAINT fk_oh_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id)
) ENGINE=InnoDB;

CREATE TABLE animal_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(64) NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  source VARCHAR(32) NOT NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'unverified',
  uploaded_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_adoc_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_adoc_user FOREIGN KEY (uploaded_by) REFERENCES users (id),
  CONSTRAINT chk_adoc_source CHECK (source IN ('owner', 'veterinarian', 'seller', 'platform')),
  CONSTRAINT chk_adoc_ver CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected'))
) ENGINE=InnoDB;

CREATE TABLE animal_health_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  recorded_at DATETIME(3) NOT NULL,
  summary VARCHAR(255) NOT NULL,
  details VARCHAR(4000) NULL,
  source VARCHAR(32) NOT NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'unverified',
  author_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_health_animal (animal_record_id, recorded_at),
  CONSTRAINT fk_health_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_health_author FOREIGN KEY (author_user_id) REFERENCES users (id),
  CONSTRAINT chk_health_source CHECK (source IN ('owner', 'veterinarian')),
  CONSTRAINT chk_health_ver CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected'))
) ENGINE=InnoDB;

CREATE TABLE animal_vaccinations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  vaccine_name VARCHAR(160) NOT NULL,
  administered_on DATE NOT NULL,
  next_due_on DATE NULL,
  source VARCHAR(32) NOT NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'unverified',
  author_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_vax_due (next_due_on),
  CONSTRAINT fk_vax_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_vax_author FOREIGN KEY (author_user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE animal_weight_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  recorded_on DATE NOT NULL,
  weight_grams INT UNSIGNED NOT NULL,
  source VARCHAR(32) NOT NULL,
  author_user_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_weight_animal (animal_record_id, recorded_on),
  CONSTRAINT fk_weight_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id)
) ENGINE=InnoDB;

CREATE TABLE product_categories (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  parent_id SMALLINT UNSIGNED NULL,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL,
  regulated_class VARCHAR(32) NOT NULL DEFAULT 'none',
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_category_slug (slug),
  CONSTRAINT fk_pcat_parent FOREIGN KEY (parent_id) REFERENCES product_categories (id),
  CONSTRAINT chk_regulated CHECK (regulated_class IN ('none', 'restricted', 'veterinary_medicine'))
) ENGINE=InnoDB;

CREATE TABLE care_requirements (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  species_id SMALLINT UNSIGNED NOT NULL,
  breed_id INT UNSIGNED NULL,
  code VARCHAR(80) NOT NULL,
  title VARCHAR(180) NOT NULL,
  tier VARCHAR(32) NOT NULL,
  description VARCHAR(2000) NOT NULL,
  product_category_id SMALLINT UNSIGNED NULL,
  service_capability VARCHAR(64) NULL,
  evidence_required TINYINT(1) NOT NULL DEFAULT 0,
  blocks_handover TINYINT(1) NOT NULL DEFAULT 0,
  min_age_days SMALLINT UNSIGNED NULL,
  max_age_days SMALLINT UNSIGNED NULL,
  min_weight_grams INT UNSIGNED NULL,
  max_weight_grams INT UNSIGNED NULL,
  experience_level VARCHAR(32) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_care_code (species_id, code),
  CONSTRAINT fk_care_species FOREIGN KEY (species_id) REFERENCES animal_species (id),
  CONSTRAINT fk_care_breed FOREIGN KEY (breed_id) REFERENCES animal_breeds (id),
  CONSTRAINT fk_care_category FOREIGN KEY (product_category_id) REFERENCES product_categories (id),
  CONSTRAINT chk_care_tier CHECK (tier IN ('essential', 'recommended', 'optional', 'professional'))
) ENGINE=InnoDB;

CREATE TABLE care_package_templates (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  species_id SMALLINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  description VARCHAR(1000) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT fk_cpt_species FOREIGN KEY (species_id) REFERENCES animal_species (id)
) ENGINE=InnoDB;

CREATE TABLE care_package_template_items (
  template_id INT UNSIGNED NOT NULL,
  requirement_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (template_id, requirement_id),
  CONSTRAINT fk_cpti_template FOREIGN KEY (template_id) REFERENCES care_package_templates (id),
  CONSTRAINT fk_cpti_requirement FOREIGN KEY (requirement_id) REFERENCES care_requirements (id)
) ENGINE=InnoDB;

CREATE TABLE animal_listings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id CHAR(36) NOT NULL,
  animal_record_id BIGINT UNSIGNED NOT NULL,
  organization_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  purpose VARCHAR(32) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'draft',
  title VARCHAR(180) NOT NULL,
  summary VARCHAR(500) NOT NULL,
  description VARCHAR(8000) NOT NULL,
  price_minor BIGINT NULL,
  adoption_fee_minor BIGINT NULL,
  currency_code CHAR(3) NOT NULL,
  country_code CHAR(2) NOT NULL,
  region_name VARCHAR(120) NULL,
  city VARCHAR(120) NOT NULL,
  collection_notes VARCHAR(1000) NULL,
  transport_available TINYINT(1) NOT NULL DEFAULT 0,
  health_summary VARCHAR(2000) NULL,
  published_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_listing_public (public_id),
  KEY idx_listing_browse (status, country_code),
  KEY idx_listing_org (organization_id, status),
  FULLTEXT KEY ft_listings (title, summary, description),
  CONSTRAINT fk_listing_animal FOREIGN KEY (animal_record_id) REFERENCES animal_records (id),
  CONSTRAINT fk_listing_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
  CONSTRAINT fk_listing_user FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT fk_listing_currency FOREIGN KEY (currency_code) REFERENCES currencies (code),
  CONSTRAINT fk_listing_country FOREIGN KEY (country_code) REFERENCES countries (code),
  CONSTRAINT chk_listing_purpose CHECK (purpose IN ('sale', 'adoption', 'rehome')),
  CONSTRAINT chk_listing_status CHECK (status IN (
    'draft', 'pending_review', 'information_required', 'approved', 'published',
    'reserved', 'purchase_pending', 'handover_pending', 'transferred',
    'withdrawn', 'suspended', 'rejected'
  ))
) ENGINE=InnoDB;
