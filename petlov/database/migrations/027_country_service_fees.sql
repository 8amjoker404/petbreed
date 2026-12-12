CREATE TABLE country_service_fees (
 country_code CHAR(2) NOT NULL PRIMARY KEY,
 service_fee_bps SMALLINT UNSIGNED NOT NULL,
 source VARCHAR(16) NOT NULL DEFAULT 'automatic',
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY (country_code) REFERENCES countries(code),
 CHECK (service_fee_bps BETWEEN 300 AND 800),
 CHECK (source IN ('automatic','admin'))
) ENGINE=InnoDB;
INSERT INTO country_service_fees (country_code,service_fee_bps)
 SELECT code,300+FLOOR(RAND()*501) FROM countries;
