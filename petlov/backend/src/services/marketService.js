const { query } = require('../config/db');
const { AppError } = require('../utils/errors');
const { toMinor, formatMinor } = require('../utils/money');

function money(value, scale) {
  if (value == null) return null;
  return formatMinor(BigInt(value), Number(scale));
}

const UNITS = ['animal', 'kilogram', 'head', 'batch', 'dozen', 'hundredweight'];

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function present(row) {
  return {
    id: row.id,
    species: row.species_name,
    speciesSlug: row.species_slug,
    breed: row.breed_name,
    countryCode: row.country_code,
    currency: row.currency_code,
    price: money(row.price_minor, row.minor_scale),
    priceMin: money(row.price_min_minor, row.minor_scale),
    priceMax: money(row.price_max_minor, row.minor_scale),
    unit: row.unit,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    observedOn: row.observed_on,
    validUntil: row.valid_until,
    notes: row.notes,
    matchKind: row.match_kind || 'exact',
    updatedAt: row.updated_at,
  };
}

const SQL = `
  SELECT q.*, s.common_name AS species_name, s.slug AS species_slug, b.name AS breed_name, c.minor_scale
  FROM market_quotations q
  JOIN animal_species s ON s.id = q.species_id
  LEFT JOIN animal_breeds b ON b.id = q.breed_id
  JOIN currencies c ON c.code = q.currency_code
`;

async function list(filters = {}) {
  const where = [];
  const params = [];
  if (filters.species) {
    where.push('s.slug = ?');
    params.push(filters.species);
  }
  if (filters.country) {
    where.push('q.country_code = ?');
    params.push(String(filters.country).toUpperCase());
  }
  const rows = await query(
    `${SQL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY q.observed_on DESC, q.id DESC LIMIT 50`,
    params,
  );
  return rows.map(present);
}

async function adminList(filters={}) {
 const page=Math.max(1,Math.min(100000,parseInt(filters.page,10)||1)),pageSize=20;
 const where=[],args=[];
 for(const [key,column] of [['species','s.slug'],['country','q.country_code']])if(filters[key]){where.push(column+'=?');args.push(String(filters[key]))}
 if(filters.search){where.push('(s.common_name LIKE ? OR b.name LIKE ? OR q.source_name LIKE ?)');args.push(...Array(3).fill('%'+String(filters.search).slice(0,120)+'%'))}
 const condition=where.length?' WHERE '+where.join(' AND '):'';
 const from=SQL.slice(SQL.indexOf('FROM market_quotations'));
 const [total]=await query('SELECT COUNT(*) n '+from+condition,args);
 const [stats]=await query('SELECT COUNT(*) total,COUNT(DISTINCT country_code) countries,COUNT(DISTINCT species_id) species FROM market_quotations');
 const rows=await query(SQL+condition+' ORDER BY q.observed_on DESC,q.id DESC LIMIT '+pageSize+' OFFSET '+((page-1)*pageSize),args);
 return {rows:rows.map(present),total:Number(total.n),pageSize,stats};
}

async function create(input) {
  const sourceName = String(input.sourceName || '').trim();
  const sourceUrl = String(input.sourceUrl || '').trim();
  if (sourceName.length < 2 || !/^https?:\/\/\S+$/i.test(sourceUrl)) {
    throw new AppError(400, 'source_required', 'A market quotation needs the source name and its public URL.');
  }
  if (!UNITS.includes(input.unit)) {
    throw new AppError(400, 'invalid_unit', 'Choose animal, kilogram, head, batch, dozen, or hundredweight.');
  }
  if (!validDate(input.observedOn)) throw new AppError(400, 'date_required', 'Enter a valid date this price was observed.');
  if (input.validUntil && (!validDate(input.validUntil) || input.validUntil < input.observedOn)) {
    throw new AppError(400, 'invalid_validity', 'The quotation expiry must be on or after its observation date.');
  }
  const species = await query('SELECT id FROM animal_species WHERE slug = ?', [input.speciesSlug]);
  if (!species.length) throw new AppError(400, 'invalid_species', 'Choose a species that exists in the catalogue.');
  const country = await query('SELECT code FROM countries WHERE code = ?', [String(input.countryCode || '').toUpperCase()]);
  if (!country.length) throw new AppError(400, 'invalid_country', 'Choose a country.');
  const currencyCode = String(input.currency || '').toUpperCase();
  const currencies = await query('SELECT minor_scale FROM currencies WHERE code = ?', [currencyCode]);
  if (!currencies.length) throw new AppError(400, 'invalid_currency', 'Choose a currency.');
  let breedId = null;
  if (input.breedSlug) {
    const breeds = await query(
      'SELECT id FROM animal_breeds WHERE species_id = ? AND slug = ?',
      [species[0].id, input.breedSlug],
    );
    if (!breeds.length) throw new AppError(400, 'invalid_breed', 'That breed is not on file for this species.');
    breedId = breeds[0].id;
  }
  const price = input.price == null || input.price === '' ? null : toMinor(input.price, currencies[0].minor_scale);
  const priceMin = input.priceMin == null || input.priceMin === '' ? null : toMinor(input.priceMin, currencies[0].minor_scale);
  const priceMax = input.priceMax == null || input.priceMax === '' ? null : toMinor(input.priceMax, currencies[0].minor_scale);
  if (price != null && price <= 0n) throw new AppError(400, 'invalid_price', 'A quoted price must be greater than zero.');
  if (priceMin != null && priceMin <= 0n) throw new AppError(400, 'invalid_price', 'A minimum price must be greater than zero.');
  if (priceMax != null && priceMax <= 0n) throw new AppError(400, 'invalid_price', 'A maximum price must be greater than zero.');
  if (priceMin != null && priceMax != null && priceMax < priceMin) {
    throw new AppError(400, 'invalid_range', 'The maximum price must be at least the minimum price.');
  }
  if (price == null && priceMin == null) {
    throw new AppError(400, 'price_required', 'Enter the quoted price or a price range.');
  }
  const matchKind = input.matchKind === 'life_stage' ? 'life_stage' : 'exact';
  const created = await query(
    `INSERT INTO market_quotations
      (species_id, breed_id, country_code, currency_code, price_minor, price_min_minor, price_max_minor,
       unit, source_name, source_url, observed_on, valid_until, notes, match_kind)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      species[0].id, breedId, country[0].code, currencyCode,
      price == null ? null : price.toString(),
      priceMin == null ? null : priceMin.toString(),
      priceMax == null ? null : priceMax.toString(),
      input.unit, sourceName, sourceUrl, input.observedOn, input.validUntil || null, input.notes || null, matchKind,
    ],
  );
  const rows = await query(`${SQL} WHERE q.id = ?`, [created.insertId]);
  return present(rows[0]);
}

module.exports = { list, create, adminList };
