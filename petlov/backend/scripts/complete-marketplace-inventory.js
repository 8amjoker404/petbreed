const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { query, withTransaction, pool } = require('../src/config/db');
const { env } = require('../src/config/env');
const market = require('../src/services/marketService');
const { clean, buildSampleProfile } = require('../src/services/sampleProfile');

const ROOT = path.resolve(__dirname, '../../frontend/public/media/catalogue');
const NAMES = ['Adler','Bram','Cleo','Dora','Ellis','Faye','Goldie','Hart','Ida','Jules','Kit','Lark','Maple','Nell','Otto','Pia','Quill','Rosa','Sable','Theo','Uma','Vesper','Willa','Yves','Zara','Arlo','Bess','Cedar','Dove','Ember','Flint','Greta','Hugo','Ivy','Juno','Kai','Lumen','Mara','Nico','Opal','Penn','Rue','Silas','Tansy','Vera','Wren','Asha','Bodhi','Cora','Dune','Esme','Farah','Gio','Hattie','Indra','Jasper','Kira','Leif','Mina','Noor','Orla','Pablo','Remy','Sage','Tess','Viggo','Yael','Zola','Ansel','Brie','Cosmo','Dahlia','Eden','Fern','Hana','Keats','Lila','Moss','Nova','Omar','Pearl','Rafi','Soren','Tilda','Wynn','Alba','Blythe','Cato','Dex','Elio','Freya','Hoku','Ines','Jory','Luz','Milo','Nia','Otis','Priya','Suki','Tove','Yara','Zuri'];
const PLACES = [['Portland','Oregon'],['Austin','Texas'],['Denver','Colorado'],['Savannah','Georgia'],['Madison','Wisconsin'],['Boise','Idaho'],['Santa Fe','New Mexico'],['Burlington','Vermont'],['Charleston','South Carolina'],['Ann Arbor','Michigan'],['Tucson','Arizona'],['Asheville','North Carolina'],['Spokane','Washington'],['Providence','Rhode Island'],['Omaha','Nebraska'],['Louisville','Kentucky'],['Bend','Oregon'],['Missoula','Montana'],['Flagstaff','Arizona'],['Ithaca','New York']];
const WEIGHT = { dogs:[7000,34000], cats:[2800,8000], birds:[25,1200], rabbits:[1100,4800], hamsters:[25,200], 'guinea-pigs':[650,1400], ferrets:[700,1900], 'small-mammals':[30,2800], 'freshwater-fish':[4,90], 'marine-fish':[6,220], reptiles:[35,4500], horses:[320000,620000], ponies:[160000,340000], goats:[18000,72000], sheep:[35000,95000], cattle:[220000,720000], poultry:[1200,4800], 'other-domestic':[20000,180000] };
const USE = { poultry:'poultry', cattle:'dairy', goats:'dairy', sheep:'meat', horses:'working', ponies:'working' };

const QUOTES = [
  {
    speciesSlug: 'betta', countryCode: 'US', currency: 'USD', unit: 'animal',
    priceMin: '4.99', priceMax: '25.99',
    sourceName: 'LiveAquaria',
    sourceUrl: 'https://www.liveaquaria.com/collections/bettas-siamese-fighting-fish',
    observedOn: '2026-12-06',
    notes: 'Advertised betta prices on the LiveAquaria collection page, from a female veiltail at 4.99 USD to a giant koi halfmoon plakat at 25.99 USD.',
  },
  {
    speciesSlug: 'chicken', countryCode: 'US', currency: 'USD', unit: 'animal',
    priceMin: '3.57', priceMax: '5.13',
    sourceName: 'Meyer Hatchery',
    sourceUrl: 'https://meyerhatchery.com/products/meat-chickens',
    observedOn: '2026-12-06',
    notes: 'Day-old chicks only. Cornish Cross broiler listed at 3.57 USD; Light Brown Leghorn day-old chicks listed at 5.13 USD on https://meyerhatchery.com/products/light-brown-leghorn-day-old-chicks. Not an adult-bird price.',
  },
  {
    speciesSlug: 'cattle', countryCode: 'US', currency: 'USD', unit: 'hundredweight',
    priceMin: '277.00', priceMax: '630.00',
    sourceName: 'USDA AMS Livestock, Poultry & Grain Market News',
    sourceUrl: 'https://www.ams.usda.gov/mnreports/ams_1828.pdf',
    observedOn: '2026-12-03',
    notes: 'Feeder steers, Medium and Large 1, dollars per hundredweight, from the weighted average report for 12/3/2026. This is not a per-head price and is not applied as an asking price.',
  },
];

function between(range, id) {
  const span = Math.max(range[1] - range[0], 1);
  return range[0] + ((Number(id) * 97) % span);
}

async function platformSeller() {
  const admin = await query(`SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id WHERE r.code = 'super_admin' ORDER BY u.id LIMIT 1`);
  if (!admin.length) throw new Error('The local administrator account is missing.');
  const existing = await query("SELECT id FROM organizations WHERE slug = 'petlov' LIMIT 1");
  if (!existing.length) throw new Error('The Petlov organization is missing.');
  await query(
    `UPDATE organizations SET name = 'Petlov', status = 'active', verification_status = 'approved',
      description = 'Animals listed by Petlov.'
     WHERE id = ?`,
    [existing[0].id],
  );
  return { orgId: existing[0].id, userId: admin[0].id };
}

async function ensureQuotes() {
  if (env.isProduction || env.paymentMode !== 'sandbox') {
    throw new Error('Quotations for sample inventory are loaded only while payments are in sandbox.');
  }
  for (const quote of QUOTES) {
    const existing = await query(
      `SELECT q.id FROM market_quotations q
       JOIN animal_species s ON s.id = q.species_id
       WHERE s.slug = ? AND q.source_url = ?`,
      [quote.speciesSlug, quote.sourceUrl],
    );
    if (!existing.length) await market.create(quote);
  }
}

async function main() {
  const { orgId, userId } = await platformSeller();
  await ensureQuotes();
  const photos = await query(
    `SELECT m.id, m.storage_key, m.alt_text, m.title, m.mime_type, m.rights_status, m.is_active,
            m.species_id, m.breed_id, s.common_name, s.slug AS species_slug, s.min_transfer_age_days,
            s.commerce_status, b.name AS breed_name, c.slug AS category_slug
     FROM catalogue_media m
     JOIN animal_species s ON s.id = m.species_id
     JOIN animal_categories c ON c.id = m.category_id
     LEFT JOIN animal_breeds b ON b.id = m.breed_id
     ORDER BY m.id`,
  );
  const reasons = { pending_review: 0, inactive: 0, prohibited: 0, missing_file: 0, already_listed: 0, created: 0 };
  const usedNames = new Set((await query('SELECT name FROM animal_records')).map((row) => row.name.toLowerCase()));
  let nameCursor = 0;
  for (const photo of photos) {
    if (photo.rights_status !== 'approved') { reasons.pending_review += 1; continue; }
    if (!photo.is_active || photo.commerce_status !== 'permitted') {
      reasons[photo.commerce_status === 'prohibited' ? 'prohibited' : 'inactive'] += 1;
      continue;
    }
    const absolute = path.resolve(ROOT, photo.storage_key);
    if (!absolute.startsWith(`${ROOT}${path.sep}`) || !fs.existsSync(absolute)) {
      reasons.missing_file += 1;
      continue;
    }
    const found = await query('SELECT id FROM animal_listings WHERE catalogue_media_id = ? LIMIT 1', [photo.id]);
    if (found.length) { reasons.already_listed += 1; continue; }
    const caption = clean(photo.alt_text);
    const named = caption.match(/^([A-Z][a-z]{2,}) the\b/);
    let name = named ? named[1] : '';
    if (!name || usedNames.has(name.toLowerCase())) {
      while (nameCursor < NAMES.length && usedNames.has(NAMES[nameCursor].toLowerCase())) nameCursor += 1;
      name = NAMES[nameCursor] || `Sample ${photo.id}`;
      nameCursor += 1;
    }
    usedNames.add(name.toLowerCase());
    const minDays = Math.max(Number(photo.min_transfer_age_days) || 0, 21);
    const days = minDays + 20 + (Number(photo.id) % 900);
    const born = new Date();
    born.setUTCDate(born.getUTCDate() - days);
    const sex = /\b(she|her|female)\b/i.test(caption) ? 'female' : /\b(he|his|male)\b/i.test(caption) ? 'male' : (photo.id % 2 ? 'male' : 'female');
    const weight = between(WEIGHT[photo.category_slug] || [500, 4000], photo.id);
    const place = PLACES[photo.id % PLACES.length];
    const profile = buildSampleProfile({
      name, sex, date_of_birth: born.toISOString().slice(0, 10), weight_grams: weight,
      alt_text: photo.alt_text, breed_name: photo.breed_name, common_name: photo.common_name,
      category_slug: photo.category_slug, city: place[0], region_name: place[1], seed: photo.id,
    });
    await withTransaction(async (connection) => {
      const animal = await connection.query(
        `INSERT INTO animal_records
          (public_id, species_id, breed_id, name, sex, date_of_birth, weight_grams, temperament, dietary_notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [randomUUID(), photo.species_id, photo.breed_id, name, sex, born.toISOString().slice(0, 10), weight, profile.temperament, profile.dietaryNotes, userId],
      );
      const animalId = animal[0].insertId;
      await connection.query(
        `INSERT INTO animal_owners (animal_record_id, user_id, organization_id, is_current, current_marker) VALUES (?, ?, ?, 1, ?)`,
        [animalId, userId, orgId, animalId],
      );
      await connection.query(
        `INSERT INTO animal_ownership_history (animal_record_id, to_user_id, note) VALUES (?, ?, 'Sample listing created by Petlov')`,
        [animalId, userId],
      );
      const listing = await connection.query(
        `INSERT INTO animal_listings
          (public_id, animal_record_id, organization_id, created_by, catalogue_media_id, purpose, intended_use,
           quantity, status, title, summary, description, price_minor, price_basis, currency_code, country_code,
           region_name, city, condition_notes, collection_notes, published_at)
         VALUES (?, ?, ?, ?, ?, 'sale', ?, 1, 'published', ?, ?, ?, NULL, 'platform_asking', 'USD', 'US', ?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
        [randomUUID(), animalId, orgId, userId, photo.id, USE[photo.category_slug] || 'companion', profile.title, profile.summary, profile.description, place[1], place[0], profile.conditionNotes, profile.collectionNotes],
      );
      await connection.query(
        `INSERT INTO listing_status_history (listing_id, to_status, actor_user_id, note) VALUES (?, 'published', ?, 'Sample listing published by Petlov')`,
        [listing[0].insertId, userId],
      );
      await connection.query(
        `INSERT INTO animal_listing_media (listing_id, storage_key, mime_type, sort_order, kind) VALUES (?, ?, ?, 0, 'photo')`,
        [listing[0].insertId, `catalogue/${photo.storage_key}`, photo.mime_type || 'image/jpeg'],
      );
    });
    reasons.created += 1;
  }

  const listings = await query(
    `SELECT l.id, l.animal_record_id, l.city, l.region_name, a.name, a.sex, a.date_of_birth, a.weight_grams,
            m.alt_text, s.common_name, s.slug AS species_slug, b.name AS breed_name, c.slug AS category_slug
     FROM animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     JOIN catalogue_media m ON m.id = l.catalogue_media_id
     JOIN animal_species s ON s.id = a.species_id
     JOIN animal_categories c ON c.id = s.category_id
     LEFT JOIN animal_breeds b ON b.id = a.breed_id
     WHERE l.catalogue_media_id IS NOT NULL`,
  );
  const extraNames = 'Alden Brynn Callum Delia Ewan Fiona Gideon Helen Idris Juniper Klaus Leona Magnus Nadia Oscar Paloma Quentin Rhea Stellan Thea Ursula Victor Winona Xander Yvette Zelda Amos Bea Cyrus Daphne Edith Felix Greta Harvey Irene Jonah Kenna Lars Mabel Nils Odette Percy Rosa Seth Tabitha Ulric Violet Walter Ximena Yusuf Zadie Anika Bruno Celia Damon Elsa Farid Gina Ingrid Johan Luca Mira Nolan Petra Rafael Selma Tomas Una Willem Xenia Zain Arthur Conrad Dina Elias Frida Henrik Imani Jens Kofi Laila Mateo Noemi Oren Rami Sana Tariq Veda Yosef Zora Ada Anselm Bette Clive Dotty Eamon Fleur Giles Hester Ivo Jocelyn Kitra Lyle Maude Niall Orla Pascal Romy Sigrid Torin Ula Vance Winnie Yves Zara Abe Bianca Colin Doris Ezra Faith Grant Holly Isaac June Kurt Lila Miles Nora Owen Pearl Quinn Reed Sophie Trent Umair Vicky Wade Yolanda Zack Amina Basil Cora Drew Elena Fabio Greta Hasan Isla Jules Kara Leon Mona Nate Olga Paolo Rita Samir Tessa Umar Vivek Wendy Xavi Yasmin Zev'.split(' ');
  let extraCursor = 0;
  const taken = new Set(listings.map((row) => String(row.name).toLowerCase()));
  let profiles = 0;
  for (const row of listings) {
    if (/^Sample \d+$/.test(row.name)) {
      while (extraCursor < extraNames.length && taken.has(extraNames[extraCursor].toLowerCase())) extraCursor += 1;
      if (extraCursor < extraNames.length) {
        row.name = extraNames[extraCursor];
        taken.add(row.name.toLowerCase());
        extraCursor += 1;
        await query('UPDATE animal_records SET name = ? WHERE id = ?', [row.name, row.animal_record_id]);
      }
    }
    if (!row.city || row.city === 'Not specified') {
      const place = PLACES[Number(row.id) % PLACES.length];
      row.city = place[0];
      row.region_name = place[1];
      await query('UPDATE animal_listings SET city = ?, region_name = ? WHERE id = ?', [row.city, row.region_name, row.id]);
    }
    const profile = buildSampleProfile({ ...row, breed_name: row.breed_name, seed: row.id });
    await query(
      `UPDATE animal_listings
       SET title = ?, summary = ?, description = ?, condition_notes = ?, collection_notes = ?
       WHERE id = ?`,
      [profile.title, profile.summary, profile.description, profile.conditionNotes, profile.collectionNotes, row.id],
    );
    await query(
      'UPDATE animal_records SET dietary_notes = ?, temperament = ? WHERE id = ?',
      [profile.dietaryNotes, profile.temperament, row.animal_record_id],
    );
    profiles += 1;
  }

  const quotations = await query(
    `SELECT id, species_id, country_code FROM market_quotations
     WHERE NOT (unit = 'animal' AND notes LIKE 'Day-old%')
     ORDER BY (unit = 'animal') DESC, observed_on DESC, id DESC`,
  );
  const bestQuote = new Map();
  for (const quote of quotations) {
    const key = `${quote.species_id}:${quote.country_code}`;
    if (!bestQuote.has(key)) bestQuote.set(key, quote.id);
  }
  const linkRows = await query(
    `SELECT l.id, a.species_id, l.country_code
     FROM animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     WHERE l.catalogue_media_id IS NOT NULL`,
  );
  for (const row of linkRows) {
    const quoteId = bestQuote.get(`${row.species_id}:${row.country_code}`);
    if (quoteId) await query('UPDATE animal_listings SET market_quote_id = ? WHERE id = ?', [quoteId, row.id]);
  }

  const species = await query(
    `SELECT DISTINCT s.id, s.slug
     FROM catalogue_media m
     JOIN animal_species s ON s.id = m.species_id
     WHERE m.rights_status = 'approved' AND m.is_active = 1 AND s.commerce_status = 'permitted'`,
  );
  let gaps = 0;
  for (const item of species) {
    const quoted = await query(
      'SELECT id FROM market_quotations WHERE species_id = ? AND country_code = ? LIMIT 1',
      [item.id, 'US'],
    );
    const reason = quoted.length
      ? null
      : 'No publicly advertised price was verified for this species during the 2026-12-06 pricing review. No quotation was created.';
    if (!reason) {
      await query('DELETE FROM market_quotation_gaps WHERE species_id = ? AND country_code = ?', [item.id, 'US']);
      continue;
    }
    await query(
      `INSERT INTO market_quotation_gaps (species_id, country_code, reason, checked_on)
       VALUES (?, 'US', ?, '2026-12-06')
       ON DUPLICATE KEY UPDATE reason = VALUES(reason), checked_on = VALUES(checked_on)`,
      [item.id, reason],
    );
    gaps += 1;
  }

  const totals = await query(
    `SELECT
       (SELECT COUNT(*) FROM catalogue_media) catalogue,
       (SELECT COUNT(*) FROM animal_listings WHERE catalogue_media_id IS NOT NULL AND status = 'published') sample_listings,
       (SELECT COUNT(*) FROM animal_listings WHERE catalogue_media_id IS NULL) other_listings,
       (SELECT COUNT(DISTINCT a.species_id) FROM animal_listings l JOIN animal_records a ON a.id = l.animal_record_id WHERE l.status = 'published') species,
       (SELECT COUNT(DISTINCT a.breed_id) FROM animal_listings l JOIN animal_records a ON a.id = l.animal_record_id WHERE l.status = 'published' AND a.breed_id IS NOT NULL) breeds,
       (SELECT COUNT(*) FROM animal_listings WHERE market_quote_id IS NOT NULL) quoted_listings,
       (SELECT COUNT(*) FROM market_quotations) quotations,
       (SELECT COUNT(*) FROM market_quotation_gaps) gaps,
       (SELECT COUNT(DISTINCT description) FROM animal_listings WHERE catalogue_media_id IS NOT NULL) distinct_profiles`,
  );
  console.log(JSON.stringify({ reasons, profiles, gaps, totals: totals[0] }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
}).finally(() => pool.end());
