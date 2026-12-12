-- Supply delivery uses parcel weight and the great-circle distance from the
-- Portland warehouse to the destination country. Country coordinates are
-- geographic centers. Product listings do not gain a manufacturer weight.

ALTER TABLE countries
  ADD COLUMN latitude DECIMAL(9,6) NULL,
  ADD COLUMN longitude DECIMAL(10,6) NULL;

ALTER TABLE warehouses
  ADD COLUMN latitude DECIMAL(9,6) NULL,
  ADD COLUMN longitude DECIMAL(10,6) NULL;

UPDATE warehouses SET latitude = 45.515230, longitude = -122.678390 WHERE city = 'Portland' AND country_code = 'US';

UPDATE countries SET latitude = 42.548598, longitude = 1.580224 WHERE code = 'AD';
UPDATE countries SET latitude = 24.182503, longitude = 54.279205 WHERE code = 'AE';
UPDATE countries SET latitude = 34.134026, longitude = 66.592161 WHERE code = 'AF';
UPDATE countries SET latitude = 17.071468, longitude = -61.785308 WHERE code = 'AG';
UPDATE countries SET latitude = 18.222874, longitude = -63.060083 WHERE code = 'AI';
UPDATE countries SET latitude = 41.141659, longitude = 20.061083 WHERE code = 'AL';
UPDATE countries SET latitude = 40.178413, longitude = 45.054908 WHERE code = 'AM';
UPDATE countries SET latitude = -12.167424, longitude = 17.651769 WHERE code = 'AO';
UPDATE countries SET latitude = -77.169875, longitude = -177.564516 WHERE code = 'AQ';
UPDATE countries SET latitude = -35.697271, longitude = -64.532385 WHERE code = 'AR';
UPDATE countries SET latitude = -14.305712, longitude = -170.700732 WHERE code = 'AS';
UPDATE countries SET latitude = 47.631858, longitude = 13.797778 WHERE code = 'AT';
UPDATE countries SET latitude = -25.697338, longitude = 134.022772 WHERE code = 'AU';
UPDATE countries SET latitude = 12.515626, longitude = -69.975640 WHERE code = 'AW';
UPDATE countries SET latitude = 60.178500, longitude = 19.915600 WHERE code = 'AX';
UPDATE countries SET latitude = 40.392051, longitude = 48.634593 WHERE code = 'AZ';
UPDATE countries SET latitude = 44.144154, longitude = 17.834672 WHERE code = 'BA';
UPDATE countries SET latitude = 13.183219, longitude = -59.557384 WHERE code = 'BB';
UPDATE countries SET latitude = 23.673729, longitude = 90.432126 WHERE code = 'BD';
UPDATE countries SET latitude = 50.618214, longitude = 4.675010 WHERE code = 'BE';
UPDATE countries SET latitude = 12.108709, longitude = -1.693282 WHERE code = 'BF';
UPDATE countries SET latitude = 42.820437, longitude = 25.251739 WHERE code = 'BG';
UPDATE countries SET latitude = 26.047985, longitude = 50.540695 WHERE code = 'BH';
UPDATE countries SET latitude = -3.261252, longitude = 29.885182 WHERE code = 'BI';
UPDATE countries SET latitude = 9.503013, longitude = 2.305715 WHERE code = 'BJ';
UPDATE countries SET latitude = 17.905617, longitude = -62.830516 WHERE code = 'BL';
UPDATE countries SET latitude = 32.315067, longitude = -64.745850 WHERE code = 'BM';
UPDATE countries SET latitude = 4.543206, longitude = 114.643096 WHERE code = 'BN';
UPDATE countries SET latitude = -16.731249, longitude = -64.452096 WHERE code = 'BO';
UPDATE countries SET latitude = 17.491904, longitude = -62.978231 WHERE code = 'BQ';
UPDATE countries SET latitude = -11.524630, longitude = -54.355207 WHERE code = 'BR';
UPDATE countries SET latitude = 24.721626, longitude = -78.072754 WHERE code = 'BS';
UPDATE countries SET latitude = 27.421639, longitude = 90.467166 WHERE code = 'BT';
UPDATE countries SET latitude = -54.423167, longitude = 3.411969 WHERE code = 'BV';
UPDATE countries SET latitude = -22.236609, longitude = 23.857800 WHERE code = 'BW';
UPDATE countries SET latitude = 53.467914, longitude = 27.964252 WHERE code = 'BY';
UPDATE countries SET latitude = 17.242525, longitude = -88.682735 WHERE code = 'BZ';
UPDATE countries SET latitude = 57.550480, longitude = -98.416805 WHERE code = 'CA';
UPDATE countries SET latitude = -12.171249, longitude = 96.836888 WHERE code = 'CC';
UPDATE countries SET latitude = -3.338630, longitude = 23.419828 WHERE code = 'CD';
UPDATE countries SET latitude = 6.331390, longitude = 20.520743 WHERE code = 'CF';
UPDATE countries SET latitude = -0.729439, longitude = 14.879733 WHERE code = 'CG';
UPDATE countries SET latitude = 46.736781, longitude = 8.286929 WHERE code = 'CH';
UPDATE countries SET latitude = 7.536779, longitude = -5.571710 WHERE code = 'CI';
UPDATE countries SET latitude = -21.222613, longitude = -159.787689 WHERE code = 'CK';
UPDATE countries SET latitude = -37.829383, longitude = -70.768634 WHERE code = 'CL';
UPDATE countries SET latitude = 6.294168, longitude = 12.948474 WHERE code = 'CM';
UPDATE countries SET latitude = 38.073255, longitude = 104.691139 WHERE code = 'CN';
UPDATE countries SET latitude = 4.187754, longitude = -72.644507 WHERE code = 'CO';
UPDATE countries SET latitude = 9.863467, longitude = -84.146736 WHERE code = 'CR';
UPDATE countries SET latitude = 21.476177, longitude = -79.698179 WHERE code = 'CU';
UPDATE countries SET latitude = 15.076412, longitude = -23.634010 WHERE code = 'CV';
UPDATE countries SET latitude = 12.199997, longitude = -68.969398 WHERE code = 'CW';
UPDATE countries SET latitude = -10.446441, longitude = 105.702095 WHERE code = 'CX';
UPDATE countries SET latitude = 35.117004, longitude = 33.375346 WHERE code = 'CY';
UPDATE countries SET latitude = 49.749174, longitude = 15.383273 WHERE code = 'CZ';
UPDATE countries SET latitude = 51.083045, longitude = 10.426171 WHERE code = 'DE';
UPDATE countries SET latitude = 11.750236, longitude = 42.613497 WHERE code = 'DJ';
UPDATE countries SET latitude = 56.001188, longitude = 9.378671 WHERE code = 'DK';
UPDATE countries SET latitude = 15.429270, longitude = -61.360472 WHERE code = 'DM';
UPDATE countries SET latitude = 18.779548, longitude = -70.434952 WHERE code = 'DO';
UPDATE countries SET latitude = 28.350970, longitude = 2.655846 WHERE code = 'DZ';
UPDATE countries SET latitude = -1.564272, longitude = -78.463033 WHERE code = 'EC';
UPDATE countries SET latitude = 58.648108, longitude = 25.916870 WHERE code = 'EE';
UPDATE countries SET latitude = 26.605170, longitude = 30.240135 WHERE code = 'EG';
UPDATE countries SET latitude = 24.215500, longitude = -12.885800 WHERE code = 'EH';
UPDATE countries SET latitude = 15.005533, longitude = 39.267240 WHERE code = 'ER';
UPDATE countries SET latitude = 28.297665, longitude = -16.537994 WHERE code = 'ES';
UPDATE countries SET latitude = 8.729390, longitude = 39.914903 WHERE code = 'ET';
UPDATE countries SET latitude = 65.015790, longitude = 25.657384 WHERE code = 'FI';
UPDATE countries SET latitude = -17.822471, longitude = 177.981446 WHERE code = 'FJ';
UPDATE countries SET latitude = -51.759013, longitude = -58.746646 WHERE code = 'FK';
UPDATE countries SET latitude = 6.878945, longitude = 158.229190 WHERE code = 'FM';
UPDATE countries SET latitude = 62.130896, longitude = -6.981106 WHERE code = 'FO';
UPDATE countries SET latitude = 46.642368, longitude = 2.194024 WHERE code = 'FR';
UPDATE countries SET latitude = -0.628448, longitude = 11.839411 WHERE code = 'GA';
UPDATE countries SET latitude = 53.978447, longitude = -2.852944 WHERE code = 'GB';
UPDATE countries SET latitude = 12.112927, longitude = -61.679379 WHERE code = 'GD';
UPDATE countries SET latitude = 42.179863, longitude = 43.378867 WHERE code = 'GE';
UPDATE countries SET latitude = 3.857430, longitude = -53.322323 WHERE code = 'GF';
UPDATE countries SET latitude = 49.458708, longitude = -2.576393 WHERE code = 'GG';
UPDATE countries SET latitude = 7.945305, longitude = -1.219233 WHERE code = 'GH';
UPDATE countries SET latitude = 36.140227, longitude = -5.345549 WHERE code = 'GI';
UPDATE countries SET latitude = 74.168472, longitude = -42.075678 WHERE code = 'GL';
UPDATE countries SET latitude = 13.428618, longitude = -15.383380 WHERE code = 'GM';
UPDATE countries SET latitude = 10.255987, longitude = -10.986949 WHERE code = 'GN';
UPDATE countries SET latitude = 16.244200, longitude = -61.543823 WHERE code = 'GP';
UPDATE countries SET latitude = 1.595464, longitude = 10.425457 WHERE code = 'GQ';
UPDATE countries SET latitude = 39.420123, longitude = 23.110369 WHERE code = 'GR';
UPDATE countries SET latitude = -54.376664, longitude = -36.775096 WHERE code = 'GS';
UPDATE countries SET latitude = 15.820879, longitude = -90.312193 WHERE code = 'GT';
UPDATE countries SET latitude = 13.445430, longitude = 144.780245 WHERE code = 'GU';
UPDATE countries SET latitude = 11.980075, longitude = -14.980187 WHERE code = 'GW';
UPDATE countries SET latitude = 4.682120, longitude = -58.913526 WHERE code = 'GY';
UPDATE countries SET latitude = 22.319300, longitude = 114.169400 WHERE code = 'HK';
UPDATE countries SET latitude = -53.084170, longitude = 73.492986 WHERE code = 'HM';
UPDATE countries SET latitude = 14.740371, longitude = -86.492517 WHERE code = 'HN';
UPDATE countries SET latitude = 44.911921, longitude = 16.625761 WHERE code = 'HR';
UPDATE countries SET latitude = 18.883520, longitude = -72.892914 WHERE code = 'HT';
UPDATE countries SET latitude = 47.225273, longitude = 19.396200 WHERE code = 'HU';
UPDATE countries SET latitude = 0.155920, longitude = 113.965382 WHERE code = 'ID';
UPDATE countries SET latitude = 53.304895, longitude = -8.241129 WHERE code = 'IE';
UPDATE countries SET latitude = 31.513542, longitude = 35.027923 WHERE code = 'IL';
UPDATE countries SET latitude = 54.228553, longitude = -4.532995 WHERE code = 'IM';
UPDATE countries SET latitude = 23.586301, longitude = 81.173004 WHERE code = 'IN';
UPDATE countries SET latitude = -7.323548, longitude = 72.435016 WHERE code = 'IO';
UPDATE countries SET latitude = 33.105076, longitude = 43.832529 WHERE code = 'IQ';
UPDATE countries SET latitude = 32.906024, longitude = 54.237077 WHERE code = 'IR';
UPDATE countries SET latitude = 65.123609, longitude = -19.056830 WHERE code = 'IS';
UPDATE countries SET latitude = 42.982011, longitude = 12.763657 WHERE code = 'IT';
UPDATE countries SET latitude = 49.215397, longitude = -2.129160 WHERE code = 'JE';
UPDATE countries SET latitude = 18.122079, longitude = -77.303589 WHERE code = 'JM';
UPDATE countries SET latitude = 31.387065, longitude = 36.957289 WHERE code = 'JO';
UPDATE countries SET latitude = 36.767388, longitude = 137.469342 WHERE code = 'JP';
UPDATE countries SET latitude = 0.689918, longitude = 37.953094 WHERE code = 'KE';
UPDATE countries SET latitude = 41.356989, longitude = 74.175329 WHERE code = 'KG';
UPDATE countries SET latitude = 12.699187, longitude = 105.039731 WHERE code = 'KH';
UPDATE countries SET latitude = 1.867667, longitude = -157.390242 WHERE code = 'KI';
UPDATE countries SET latitude = -11.658861, longitude = 43.348266 WHERE code = 'KM';
UPDATE countries SET latitude = 17.314736, longitude = -62.745604 WHERE code = 'KN';
UPDATE countries SET latitude = 40.191981, longitude = 127.337981 WHERE code = 'KP';
UPDATE countries SET latitude = 36.402387, longitude = 127.762246 WHERE code = 'KR';
UPDATE countries SET latitude = 29.281361, longitude = 47.563111 WHERE code = 'KW';
UPDATE countries SET latitude = 19.311232, longitude = -81.252032 WHERE code = 'KY';
UPDATE countries SET latitude = 47.641465, longitude = 66.375919 WHERE code = 'KZ';
UPDATE countries SET latitude = 18.117283, longitude = 103.763759 WHERE code = 'LA';
UPDATE countries SET latitude = 33.911602, longitude = 35.896519 WHERE code = 'LB';
UPDATE countries SET latitude = 13.895749, longitude = -60.968951 WHERE code = 'LC';
UPDATE countries SET latitude = 47.146276, longitude = 9.547675 WHERE code = 'LI';
UPDATE countries SET latitude = 7.696631, longitude = 80.669312 WHERE code = 'LK';
UPDATE countries SET latitude = 6.520130, longitude = -9.258989 WHERE code = 'LR';
UPDATE countries SET latitude = -29.601681, longitude = 28.244753 WHERE code = 'LS';
UPDATE countries SET latitude = 55.294374, longitude = 23.946022 WHERE code = 'LT';
UPDATE countries SET latitude = 49.775235, longitude = 6.103230 WHERE code = 'LU';
UPDATE countries SET latitude = 56.813853, longitude = 24.693671 WHERE code = 'LV';
UPDATE countries SET latitude = 27.202916, longitude = 17.911334 WHERE code = 'LY';
UPDATE countries SET latitude = 28.687598, longitude = -8.817213 WHERE code = 'MA';
UPDATE countries SET latitude = 43.747982, longitude = 7.412821 WHERE code = 'MC';
UPDATE countries SET latitude = 47.072567, longitude = 28.391112 WHERE code = 'MD';
UPDATE countries SET latitude = 42.736948, longitude = 19.295051 WHERE code = 'ME';
UPDATE countries SET latitude = 18.078012, longitude = -63.066785 WHERE code = 'MF';
UPDATE countries SET latitude = -19.041636, longitude = 46.684935 WHERE code = 'MG';
UPDATE countries SET latitude = 7.307930, longitude = 168.720160 WHERE code = 'MH';
UPDATE countries SET latitude = 41.594029, longitude = 21.709989 WHERE code = 'MK';
UPDATE countries SET latitude = 17.168146, longitude = -4.346400 WHERE code = 'ML';
UPDATE countries SET latitude = 19.901228, longitude = 97.088923 WHERE code = 'MM';
UPDATE countries SET latitude = 47.086445, longitude = 103.398736 WHERE code = 'MN';
UPDATE countries SET latitude = 22.198700, longitude = 113.543900 WHERE code = 'MO';
UPDATE countries SET latitude = 15.178064, longitude = 145.741197 WHERE code = 'MP';
UPDATE countries SET latitude = 14.642697, longitude = -61.014324 WHERE code = 'MQ';
UPDATE countries SET latitude = 20.466731, longitude = -10.495079 WHERE code = 'MR';
UPDATE countries SET latitude = 16.735363, longitude = -62.186933 WHERE code = 'MS';
UPDATE countries SET latitude = 35.890523, longitude = 14.441922 WHERE code = 'MT';
UPDATE countries SET latitude = -20.281423, longitude = 57.564157 WHERE code = 'MU';
UPDATE countries SET latitude = -0.606558, longitude = 73.100762 WHERE code = 'MV';
UPDATE countries SET latitude = -13.128986, longitude = 34.234412 WHERE code = 'MW';
UPDATE countries SET latitude = 23.874361, longitude = -101.553997 WHERE code = 'MX';
UPDATE countries SET latitude = 3.671661, longitude = 114.633303 WHERE code = 'MY';
UPDATE countries SET latitude = -17.525230, longitude = 35.208577 WHERE code = 'MZ';
UPDATE countries SET latitude = -21.908582, longitude = 18.164513 WHERE code = 'NA';
UPDATE countries SET latitude = -21.330034, longitude = 165.507670 WHERE code = 'NC';
UPDATE countries SET latitude = 17.081054, longitude = 8.868632 WHERE code = 'NE';
UPDATE countries SET latitude = -29.037654, longitude = 167.952596 WHERE code = 'NF';
UPDATE countries SET latitude = 9.610294, longitude = 8.147715 WHERE code = 'NG';
UPDATE countries SET latitude = 12.893567, longitude = -85.016088 WHERE code = 'NI';
UPDATE countries SET latitude = 52.134054, longitude = 5.554136 WHERE code = 'NL';
UPDATE countries SET latitude = 64.977759, longitude = 16.670259 WHERE code = 'NO';
UPDATE countries SET latitude = 28.300921, longitude = 84.133890 WHERE code = 'NP';
UPDATE countries SET latitude = -0.522102, longitude = 166.929376 WHERE code = 'NR';
UPDATE countries SET latitude = -19.052309, longitude = -169.868781 WHERE code = 'NU';
UPDATE countries SET latitude = -43.827654, longitude = 170.690355 WHERE code = 'NZ';
UPDATE countries SET latitude = 20.724283, longitude = 55.841088 WHERE code = 'OM';
UPDATE countries SET latitude = 8.439537, longitude = -80.144288 WHERE code = 'PA';
UPDATE countries SET latitude = -8.522718, longitude = -74.114162 WHERE code = 'PE';
UPDATE countries SET latitude = -17.674684, longitude = -149.400417 WHERE code = 'PF';
UPDATE countries SET latitude = -7.156913, longitude = 144.834894 WHERE code = 'PG';
UPDATE countries SET latitude = 15.586542, longitude = 121.822089 WHERE code = 'PH';
UPDATE countries SET latitude = 30.116188, longitude = 69.088351 WHERE code = 'PK';
UPDATE countries SET latitude = 52.068481, longitude = 19.435733 WHERE code = 'PL';
UPDATE countries SET latitude = 46.951539, longitude = -56.324654 WHERE code = 'PM';
UPDATE countries SET latitude = -24.366122, longitude = -128.314985 WHERE code = 'PN';
UPDATE countries SET latitude = 18.216224, longitude = -66.494253 WHERE code = 'PR';
UPDATE countries SET latitude = 31.930819, longitude = 35.242512 WHERE code = 'PS';
UPDATE countries SET latitude = 39.675292, longitude = -7.933662 WHERE code = 'PT';
UPDATE countries SET latitude = 7.534776, longitude = 134.579651 WHERE code = 'PW';
UPDATE countries SET latitude = -23.421906, longitude = -58.389064 WHERE code = 'PY';
UPDATE countries SET latitude = 25.318528, longitude = 51.197949 WHERE code = 'QA';
UPDATE countries SET latitude = -21.119825, longitude = 55.543935 WHERE code = 'RE';
UPDATE countries SET latitude = 45.824549, longitude = 25.094158 WHERE code = 'RO';
UPDATE countries SET latitude = 44.026799, longitude = 20.856774 WHERE code = 'RS';
UPDATE countries SET latitude = 59.039434, longitude = 98.670499 WHERE code = 'RU';
UPDATE countries SET latitude = -2.014687, longitude = 29.919440 WHERE code = 'RW';
UPDATE countries SET latitude = 24.136038, longitude = 44.600958 WHERE code = 'SA';
UPDATE countries SET latitude = -9.613105, longitude = 160.164758 WHERE code = 'SB';
UPDATE countries SET latitude = -4.660002, longitude = 55.472508 WHERE code = 'SC';
UPDATE countries SET latitude = 15.670602, longitude = 29.951458 WHERE code = 'SD';
UPDATE countries SET latitude = 62.734210, longitude = 17.062432 WHERE code = 'SE';
UPDATE countries SET latitude = 1.352825, longitude = 103.810258 WHERE code = 'SG';
UPDATE countries SET latitude = -15.962963, longitude = -5.717392 WHERE code = 'SH';
UPDATE countries SET latitude = 46.137592, longitude = 14.890637 WHERE code = 'SI';
UPDATE countries SET latitude = 78.573189, longitude = 16.036379 WHERE code = 'SJ';
UPDATE countries SET latitude = 48.698084, longitude = 19.581015 WHERE code = 'SK';
UPDATE countries SET latitude = 8.561330, longitude = -11.786567 WHERE code = 'SL';
UPDATE countries SET latitude = 43.942821, longitude = 12.461278 WHERE code = 'SM';
UPDATE countries SET latitude = 14.228861, longitude = -14.610875 WHERE code = 'SN';
UPDATE countries SET latitude = 6.524535, longitude = 45.400379 WHERE code = 'SO';
UPDATE countries SET latitude = 4.098724, longitude = -55.855514 WHERE code = 'SR';
UPDATE countries SET latitude = 7.657782, longitude = 30.385186 WHERE code = 'SS';
UPDATE countries SET latitude = 0.227447, longitude = 6.606159 WHERE code = 'ST';
UPDATE countries SET latitude = 13.758042, longitude = -88.859115 WHERE code = 'SV';
UPDATE countries SET latitude = 18.039426, longitude = -63.068831 WHERE code = 'SX';
UPDATE countries SET latitude = 35.097511, longitude = 38.511732 WHERE code = 'SY';
UPDATE countries SET latitude = -26.562541, longitude = 31.510686 WHERE code = 'SZ';
UPDATE countries SET latitude = 21.799865, longitude = -71.740589 WHERE code = 'TC';
UPDATE countries SET latitude = 15.283494, longitude = 18.427114 WHERE code = 'TD';
UPDATE countries SET latitude = -11.566225, longitude = 47.290948 WHERE code = 'TF';
UPDATE countries SET latitude = 8.660743, longitude = 0.899086 WHERE code = 'TG';
UPDATE countries SET latitude = 13.662228, longitude = 101.086751 WHERE code = 'TH';
UPDATE countries SET latitude = 38.569331, longitude = 70.942153 WHERE code = 'TJ';
UPDATE countries SET latitude = -9.195175, longitude = -171.852660 WHERE code = 'TK';
UPDATE countries SET latitude = -8.809895, longitude = 125.950240 WHERE code = 'TL';
UPDATE countries SET latitude = 39.060691, longitude = 58.457736 WHERE code = 'TM';
UPDATE countries SET latitude = 34.086362, longitude = 9.655876 WHERE code = 'TN';
UPDATE countries SET latitude = -21.159272, longitude = -175.204159 WHERE code = 'TO';
UPDATE countries SET latitude = 38.932074, longitude = 35.568868 WHERE code = 'TR';
UPDATE countries SET latitude = 10.415516, longitude = -61.372366 WHERE code = 'TT';
UPDATE countries SET latitude = -8.514702, longitude = 179.217834 WHERE code = 'TV';
UPDATE countries SET latitude = 23.697800, longitude = 120.960500 WHERE code = 'TW';
UPDATE countries SET latitude = -6.355794, longitude = 34.818322 WHERE code = 'TZ';
UPDATE countries SET latitude = 48.657533, longitude = 31.273772 WHERE code = 'UA';
UPDATE countries SET latitude = 1.282173, longitude = 32.343718 WHERE code = 'UG';
UPDATE countries SET latitude = 19.302046, longitude = 166.638003 WHERE code = 'UM';
UPDATE countries SET latitude = 38.820809, longitude = -96.331617 WHERE code = 'US';
UPDATE countries SET latitude = -32.781950, longitude = -56.019195 WHERE code = 'UY';
UPDATE countries SET latitude = 41.487907, longitude = 63.854830 WHERE code = 'UZ';
UPDATE countries SET latitude = 41.904024, longitude = 12.451313 WHERE code = 'VA';
UPDATE countries SET latitude = 13.254808, longitude = -61.193766 WHERE code = 'VC';
UPDATE countries SET latitude = 7.148325, longitude = -66.364921 WHERE code = 'VE';
UPDATE countries SET latitude = 18.421958, longitude = -64.624065 WHERE code = 'VG';
UPDATE countries SET latitude = 17.738010, longitude = -64.761553 WHERE code = 'VI';
UPDATE countries SET latitude = 16.517347, longitude = 105.913388 WHERE code = 'VN';
UPDATE countries SET latitude = -15.189132, longitude = 166.849127 WHERE code = 'VU';
UPDATE countries SET latitude = -14.283442, longitude = -178.127356 WHERE code = 'WF';
UPDATE countries SET latitude = -13.634253, longitude = -172.441077 WHERE code = 'WS';
UPDATE countries SET latitude = 16.001393, longitude = 47.468158 WHERE code = 'YE';
UPDATE countries SET latitude = -12.824468, longitude = 45.128142 WHERE code = 'YT';
UPDATE countries SET latitude = -28.553619, longitude = 24.752527 WHERE code = 'ZA';
UPDATE countries SET latitude = -13.162833, longitude = 27.755214 WHERE code = 'ZM';
UPDATE countries SET latitude = -18.927001, longitude = 29.717830 WHERE code = 'ZW';

CREATE TABLE IF NOT EXISTS category_parcel_weights (
  category_id SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  grams INT UNSIGNED NOT NULL,
  CONSTRAINT fk_parcel_weight_category FOREIGN KEY (category_id) REFERENCES product_categories (id)
) ENGINE=InnoDB;

INSERT INTO category_parcel_weights (category_id, grams)
SELECT id, CASE slug
  WHEN 'aquariums' THEN 3500
  WHEN 'bedding' THEN 2500
  WHEN 'collars' THEN 200
  WHEN 'enclosures' THEN 6000
  WHEN 'equestrian' THEN 3000
  WHEN 'farm' THEN 8000
  WHEN 'feeding' THEN 700
  WHEN 'food' THEN 2000
  WHEN 'grooming' THEN 400
  WHEN 'hygiene' THEN 900
  WHEN 'terrariums' THEN 4500
  WHEN 'toys' THEN 300
  WHEN 'transport' THEN 4500
  WHEN 'treats' THEN 400
END
FROM product_categories
WHERE slug IN ('aquariums','bedding','collars','enclosures','equestrian','farm','feeding','food','grooming','hygiene','terrariums','toys','transport','treats');

CREATE TABLE IF NOT EXISTS parcel_tariff (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  cents_per_100g SMALLINT UNSIGNED NOT NULL,
  cents_per_100km SMALLINT UNSIGNED NOT NULL,
  CHECK (id = 1),
  CHECK (cents_per_100g > 0),
  CHECK (cents_per_100km > 0)
) ENGINE=InnoDB;

INSERT IGNORE INTO parcel_tariff (id, cents_per_100g, cents_per_100km) VALUES (1, 3, 6);
