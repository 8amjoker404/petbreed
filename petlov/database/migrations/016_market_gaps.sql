-- Record species that were checked and have no verified quotation.
-- Hundredweight is used for livestock reports that are not priced per animal.

ALTER TABLE market_quotations DROP CHECK chk_mq_unit;

ALTER TABLE market_quotations
  ADD CONSTRAINT chk_mq_unit CHECK (unit IN (
    'animal', 'kilogram', 'head', 'batch', 'dozen', 'hundredweight'
  ));

CREATE TABLE market_quotation_gaps (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  species_id SMALLINT UNSIGNED NOT NULL,
  country_code CHAR(2) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  checked_on DATE NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_market_gap (species_id, country_code),
  CONSTRAINT fk_gap_species FOREIGN KEY (species_id) REFERENCES animal_species (id),
  CONSTRAINT fk_gap_country FOREIGN KEY (country_code) REFERENCES countries (code)
) ENGINE=InnoDB;
