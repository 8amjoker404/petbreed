INSERT IGNORE INTO currencies (code,name,minor_scale,symbol) VALUES ('USD','US dollar',2,'$');
INSERT IGNORE INTO countries (code,name,default_currency) VALUES ('US','United States','USD');
CREATE TABLE jurisdiction_tax_rules (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 country_code CHAR(2) NOT NULL,
 region VARCHAR(120) NOT NULL DEFAULT '',
 city VARCHAR(120) NOT NULL DEFAULT '',
 rate_mills INT UNSIGNED NOT NULL,
 effective_from DATE NOT NULL,
 effective_until DATE NOT NULL,
 source_url VARCHAR(500) NOT NULL,
 include_delivery TINYINT(1) NOT NULL DEFAULT 1,
 include_service_fee TINYINT(1) NOT NULL DEFAULT 1,
 active TINYINT(1) NOT NULL DEFAULT 1,
 UNIQUE KEY uq_tax_period(country_code,region,city,effective_from),
 FOREIGN KEY(country_code) REFERENCES countries(code),
 CHECK(rate_mills<=100000),
 CHECK(effective_until>=effective_from)
);
INSERT INTO jurisdiction_tax_rules(country_code,region,city,rate_mills,effective_from,effective_until,source_url)
VALUES('US','california','san francisco',8625,'2026-10-01','2026-12-31','https://cdtfa.ca.gov/taxes-and-fees/rates.aspx');
ALTER TABLE orders ADD COLUMN tax_quote JSON NULL;
