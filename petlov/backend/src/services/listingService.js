const { query, exec, withTransaction } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { toMinor } = require('../utils/money');
const { ageInDays } = require('../utils/text');
const { canTransition } = require('../policies/listingStates');
const { requireMember } = require('./organizationService');
const { audit } = require('./auditService');
const { notify } = require('./notificationService');
const { catalogueSeller } = require('./catalogueSeller');

const PUBLIC_LISTING_SQL = `
  SELECT l.public_id AS id, l.purpose, l.status, l.title, l.summary, l.description,
         l.price_minor, l.price_basis, l.market_quote_id, l.adoption_fee_minor, l.currency_code, l.country_code, l.region_name, l.city,
         l.catalogue_media_id,
         l.collection_notes, l.transport_available, l.health_summary, l.vaccination_summary,
         l.intended_use, l.quantity, l.condition_notes, l.view_count, l.enquiry_count, l.published_at,
         a.public_id AS animal_id, a.name AS animal_name, a.sex, a.date_of_birth, a.color,
         a.temperament, a.weight_grams, a.size_label, a.dietary_notes, a.special_care, a.attribute_values,
         s.slug AS species_slug, s.common_name AS species_name, s.commerce_status,
         c.slug AS category_slug, c.name AS category_name,
         b.slug AS breed_slug, b.name AS breed_name, a.custom_breed,
         o.public_id AS seller_id, o.name AS seller_name, o.description AS seller_description, o.slug AS seller_slug, o.verification_status, o.city AS seller_city,
         u.public_id AS seller_user_id,
         d.name AS demo_seller_name, d.slug AS demo_seller_slug, d.is_platform AS demo_is_platform,
         d.city AS demo_seller_city, d.demonstration_note AS demo_note,
         mq.id AS quote_id, mq.price_minor AS quote_price_minor, mq.price_min_minor AS quote_price_min_minor,
         mq.price_max_minor AS quote_price_max_minor, mq.currency_code AS quote_currency, mq.unit AS quote_unit,
         mq.source_name AS quote_source_name, mq.source_url AS quote_source_url, mq.observed_on AS quote_observed_on,
         mq.notes AS quote_notes,
         qc.minor_scale AS quote_minor_scale
  FROM animal_listings l
  JOIN animal_records a ON a.id = l.animal_record_id
  JOIN animal_species s ON s.id = a.species_id
  JOIN animal_categories c ON c.id = s.category_id
  LEFT JOIN animal_breeds b ON b.id = a.breed_id
  JOIN organizations o ON o.id = l.organization_id
  JOIN users u ON u.id = l.created_by
  LEFT JOIN demonstration_sellers d ON d.id = l.demonstration_seller_id
  LEFT JOIN market_quotations mq ON mq.id = COALESCE(
    l.market_quote_id,
    (SELECT q.id FROM market_quotations q
     WHERE q.species_id = a.species_id AND q.country_code = l.country_code
       AND (q.breed_id IS NULL OR q.breed_id = a.breed_id)
       AND (q.valid_until IS NULL OR q.valid_until >= CURRENT_DATE)
     ORDER BY (q.breed_id IS NOT NULL) DESC, q.observed_on DESC, q.id DESC LIMIT 1)
  )
  LEFT JOIN currencies qc ON qc.code = mq.currency_code
`;

function platformLister() {
  return {
    name: 'Loving Hearts Pet',
    profileTitle: 'Listed by Loving Hearts Pet',
    profileDescription: 'Loving Hearts Pet lists this animal directly.',
  };
}

function presentListing(row, media) {
  if (!row) return null;
  const catalogue = row.catalogue_media_id != null;
  const stored = row.demo_seller_name ? { platform: Boolean(row.demo_is_platform), name: row.demo_seller_name, slug: row.demo_seller_slug, note: row.demo_note, city: row.demo_seller_city } : null;
  const shown = stored || (catalogue ? catalogueSeller(row.id, row.city) : null);
  const isPlatformListing = shown ? shown.platform : row.seller_slug === 'petlov';
  const lister = isPlatformListing ? platformLister() : null;
  const sellerName = shown ? shown.name : row.seller_name;
  return {
    id: row.id,
    purpose: row.purpose,
    intendedUse: row.intended_use,
    quantity: Number(row.quantity || 1),
    conditionNotes: row.condition_notes,
    viewCount: Number(row.view_count || 0),
    enquiryCount: Number(row.enquiry_count || 0),
    publishedAt: row.published_at,
    status: row.status,
    title: row.title,
    summary: row.summary,
    description: row.description,
    price: row.price_minor == null ? null : String(row.price_minor),
    priceBasis: row.price_basis || (isPlatformListing ? 'platform_asking' : 'seller_asking'),
    marketQuoteId: row.market_quote_id == null ? null : Number(row.market_quote_id),
    pricingNote: null,
    marketReference: row.quote_id == null ? null : {
      price: row.quote_price_minor == null ? null : String(row.quote_price_minor),
      priceMin: row.quote_price_min_minor == null ? null : String(row.quote_price_min_minor),
      priceMax: row.quote_price_max_minor == null ? null : String(row.quote_price_max_minor),
      currency: row.quote_currency, unit: row.quote_unit, sourceName: row.quote_source_name,
      sourceUrl: row.quote_source_url, observedOn: row.quote_observed_on, notes: row.quote_notes, minorScale: Number(row.quote_minor_scale),
    },
    adoptionFee: row.adoption_fee_minor == null ? null : String(row.adoption_fee_minor),
    currency: row.currency_code,
    location: {
      countryCode: row.country_code,
      region: row.region_name,
      city: row.city,
    },
    collectionNotes: row.collection_notes,
    transportAvailable: Boolean(row.transport_available),
    healthSummary: row.health_summary,
    vaccinationSummary: row.vaccination_summary,
    animal: {
      id: row.animal_id,
      name: row.animal_name,
      sex: row.sex,
      dateOfBirth: row.date_of_birth,
      color: row.color,
      temperament: row.temperament,
      weightGrams: row.weight_grams,
      sizeLabel: row.size_label,
      dietaryNotes: row.dietary_notes,
      specialCare: row.special_care,
      species: { slug: row.species_slug, name: row.species_name },
      category: { slug: row.category_slug, name: row.category_name },
      breed: row.breed_slug ? { slug: row.breed_slug, name: row.breed_name } : row.custom_breed ? { slug: null, name: row.custom_breed } : null,
    },
    seller: {
      id: row.seller_id,
      userId: catalogue || isPlatformListing ? null : row.seller_user_id,
      name: sellerName,
      profileTitle: isPlatformListing ? lister.profileTitle : sellerName,
      profileDescription: isPlatformListing ? lister.profileDescription : (stored ? stored.note : catalogue ? null : row.seller_description),
      profileSlug: stored ? stored.slug : null,
      verified: !catalogue && !isPlatformListing && !stored && row.verification_status === 'approved',
      city: stored ? stored.city : (catalogue || isPlatformListing ? row.city : row.seller_city),
      isPlatformListing,
      demonstration: Boolean(stored),
      displayLabel: isPlatformListing ? 'Loving Hearts Pet marketplace listing' : 'Independent seller',
    },
    media: media || [],
    catalogue,
  };
}

async function mediaFor(listingIds) {
  if (!listingIds.length) return new Map();
  const rows = await query(
    `SELECT l.public_id AS listing_id, m.id, m.mime_type, m.kind, m.sort_order, m.storage_key
     FROM animal_listing_media m
     JOIN animal_listings l ON l.id = m.listing_id
     WHERE l.public_id IN (${listingIds.map(() => '?').join(',')})
     ORDER BY m.sort_order, m.id`,
    listingIds,
  );
  const map = new Map();
  for (const row of rows) {
    const list = map.get(row.listing_id) || [];
    if (list.length) continue;
    list.push({
      id: row.id,
      mimeType: row.mime_type,
      kind: row.kind,
      url: /^catalogue\/[\w-]+\.(?:jpg|png)$/i.test(row.storage_key)
        ? `/media/${row.storage_key}`
        : `${env.apiPublicUrl.replace(/\/$/, '')}/api/v1/media/listings/${row.id}`,
    });
    map.set(row.listing_id, list);
  }
  return map;
}

async function browse(filters) {
  const where = ["l.status = 'published'"];
  const params = [];
  if (filters.species) {
    where.push('s.slug = ?');
    params.push(filters.species);
  }
  if (filters.breed) {
    where.push('b.slug = ?');
    params.push(filters.breed);
  }
  if (filters.category) {
    where.push('c.slug = ?');
    params.push(filters.category);
  }
  if (filters.country) {
    where.push('l.country_code = ?');
    params.push(filters.country);
  }
  if (filters.purpose) {
    where.push('l.purpose = ?');
    params.push(filters.purpose);
  }
  if (filters.q) {
    where.push('MATCH(l.title, l.summary, l.description) AGAINST (? IN BOOLEAN MODE)');
    params.push(`${filters.q}*`);
  }
  if (filters.sex && ['female', 'male', 'unknown'].includes(String(filters.sex))) {
    where.push('a.sex = ?');
    params.push(filters.sex);
  }
  if (filters.city) {
    where.push('l.city LIKE ?');
    params.push(`%${String(filters.city).slice(0, 80)}%`);
  }
  if (filters.region) {
    where.push('l.region_name LIKE ?');
    params.push(`%${String(filters.region).slice(0, 80)}%`);
  }
  if (filters.minPrice) {
    where.push('l.price_minor >= ?');
    params.push(toMinor(filters.minPrice, 2).toString());
  }
  if (filters.maxPrice) {
    where.push('l.price_minor <= ?');
    params.push(toMinor(filters.maxPrice, 2).toString());
  }
  if (filters.minAgeDays) {
    where.push('a.date_of_birth IS NOT NULL AND a.date_of_birth <= DATE_SUB(CURRENT_DATE, INTERVAL ? DAY)');
    params.push(Math.max(Number(filters.minAgeDays) || 0, 0));
  }
  if (filters.maxAgeDays) {
    where.push('a.date_of_birth IS NOT NULL AND a.date_of_birth >= DATE_SUB(CURRENT_DATE, INTERVAL ? DAY)');
    params.push(Math.max(Number(filters.maxAgeDays) || 0, 0));
  }
  if (filters.availability === 'reserved') {
    where[0] = "l.status = 'reserved'";
  }
  const uses = ['companion', 'breeding', 'dairy', 'meat', 'poultry', 'working', 'other'];
  if (uses.includes(filters.intendedUse)) {
    where.push('l.intended_use = ?');
    params.push(filters.intendedUse);
  }
  if (filters.minWeight) {
    where.push('a.weight_grams >= ?');
    params.push(Math.max(Number(filters.minWeight) || 0, 0));
  }
  if (filters.maxWeight) {
    where.push('a.weight_grams <= ?');
    params.push(Math.max(Number(filters.maxWeight) || 0, 0));
  }
  const limit = Math.min(Math.max(Number(filters.limit) || 24, 1), 60);
  const offset = Math.max(Number(filters.offset) || 0, 0);
  let order = 'l.published_at DESC';
  if (filters.sort === 'price_asc') order = 'l.price_minor ASC, l.published_at DESC';
  if (filters.sort === 'price_desc') order = 'l.price_minor DESC, l.published_at DESC';
  const rows = await query(
    `${PUBLIC_LISTING_SQL} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const media = await mediaFor(rows.map((row) => row.id));
  return rows.map((row) => presentListing(row, media.get(row.id) || []));
}

async function getByPublicId(publicId, { includeUnpublished } = {}) {
  const rows = await query(`${PUBLIC_LISTING_SQL} WHERE l.public_id = ?`, [publicId]);
  if (!rows.length) throw new AppError(404, 'not_found', 'That animal listing could not be found.');
  if (!includeUnpublished && !['published', 'reserved'].includes(rows[0].status)) {
    throw new AppError(404, 'not_found', 'That animal listing could not be found.');
  }
  if (!includeUnpublished) {
    await query('UPDATE animal_listings SET view_count = view_count + 1 WHERE public_id = ?', [publicId]);
  }
  const media = await mediaFor([publicId]);
  return { row: rows[0], listing: presentListing(rows[0], media.get(publicId) || []) };
}

async function assertWelfare(connection, species, input, countryCode) {
  if (species.commerce_status === 'prohibited') {
    throw new AppError(400, 'species_prohibited', 'This species cannot be listed on Loving Hearts Pet.');
  }
  const regional = await exec(
    connection,
    'SELECT status FROM species_regional_rules WHERE species_id = ? AND country_code = ?',
    [species.id, countryCode],
  );
  if (regional.length && regional[0].status === 'prohibited') {
    throw new AppError(400, 'species_region_blocked', 'This species cannot be transferred in the selected country.');
  }
  const days = ageInDays(input.dateOfBirth);
  if (input.dateOfBirth && days != null && days < species.min_transfer_age_days) {
    throw new AppError(400, 'underage_transfer', 'This animal is below the minimum age Loving Hearts Pet allows for transfer.');
  }
}

function parseCustomBreed(input) {
  if(input.customBreed==null||input.customBreed==='')return null;
  if(typeof input.customBreed!=='string'||input.customBreed.trim().length>120||/[\x00-\x1f\x7f]/.test(input.customBreed)||input.breedSlug)
    throw new AppError(400,'invalid_breed','Enter a breed or variety up to 120 characters, or choose an existing breed.');
  return input.customBreed.trim()||null;
}

async function createListing(user, input, { platformManaged = false } = {}) {
  let org;
  if (platformManaged) {
    const platformOrgs = await query("SELECT * FROM organizations WHERE slug = 'petlov' AND status = 'active' LIMIT 1");
    if (!platformOrgs.length) throw new AppError(409, 'platform_listing_unavailable', 'Loving Hearts Pet marketplace listings are not configured.');
    org = { ...platformOrgs[0], member_role: 'owner' };
  } else {
    org = await requireMember(user.id, input.organizationId);
  }
  if (!['owner', 'manager'].includes(org.member_role)) {
    throw new AppError(403, 'forbidden', 'You do not have permission to create listings for this business.');
  }
  const speciesRows = await query('SELECT * FROM animal_species WHERE slug = ? AND is_active = 1', [input.speciesSlug]);
  if (!speciesRows.length) throw new AppError(400, 'invalid_species', 'Choose a species from the directory.');
  const species = speciesRows[0];
  if (species.commerce_status === 'prohibited') {
    throw new AppError(400, 'species_prohibited', 'This species cannot be listed on Loving Hearts Pet.');
  }
  const customBreed = parseCustomBreed(input);
  let breed = null;
  if (input.breedSlug) {
    const breeds = await query('SELECT * FROM animal_breeds WHERE species_id = ? AND slug = ?', [species.id, input.breedSlug]);
    if (!breeds.length) throw new AppError(400, 'invalid_breed', 'Choose a breed or variety for this species.');
    breed = breeds[0];
  }
  if (!['sale', 'adoption', 'rehome'].includes(input.purpose)) {
    throw new AppError(400, 'invalid_purpose', 'Choose sale, adoption, or rehoming.');
  }
  const currency = String(input.currency || 'USD').toUpperCase();
  const currencies = await query('SELECT minor_scale FROM currencies WHERE code = ?', [currency]);
  if (!currencies.length) throw new AppError(400, 'invalid_currency', 'Choose a supported currency.');
  const country = String(input.countryCode || org.country_code).toUpperCase();
  if (!platformManaged && country !== org.country_code) {
    throw new AppError(400, 'cross_border_disabled', 'Cross-border animal listings are not enabled.');
  }
  const price = input.purpose === 'sale' ? toMinor(input.price, currencies[0].minor_scale) : null;
  const adoptionFee = input.adoptionFee == null || input.adoptionFee === ''
    ? null
    : toMinor(input.adoptionFee, currencies[0].minor_scale);
  if (input.purpose === 'sale' && (price == null || price <= 0n)) {
    throw new AppError(400, 'invalid_price', 'Enter a price for this animal.');
  }
  const sex = ['female', 'male', 'unknown'].includes(String(input.sex || '').toLowerCase())
    ? String(input.sex).toLowerCase()
    : null;
  if (!sex) throw new AppError(400, 'invalid_sex', 'Choose female, male, or unknown.');
  if (String(input.name || '').trim().length < 1 || String(input.title || '').trim().length < 3) {
    throw new AppError(400, 'invalid_listing', 'Enter the animal name and a listing title.');
  }
  if (!String(input.city || '').trim()) throw new AppError(400, 'invalid_location', 'Enter the city where the animal can be collected.');
  const uses = ['companion', 'breeding', 'dairy', 'meat', 'poultry', 'working', 'other'];
  const intendedUse = uses.includes(input.intendedUse) ? input.intendedUse : 'companion';
  const quantity = Math.min(Math.max(Number(input.quantity) || 1, 1), 10000);
  if (!input.dateOfBirth && input.age) {
    const unitDays = input.ageUnit === 'days' ? 1 : input.ageUnit === 'months' ? 30 : 365;
    const days = Math.max(Number(input.age) || 0, 0) * unitDays;
    const born = new Date();
    born.setUTCDate(born.getUTCDate() - days);
    input.dateOfBirth = born.toISOString().slice(0, 10);
  }
  const publicListing = uuid();
  const publicAnimal = uuid();
  await withTransaction(async (connection) => {
    await assertWelfare(connection, species, input, country);
    const animal = await exec(
      connection,
      `INSERT INTO animal_records
        (public_id, species_id, breed_id, custom_breed, name, sex, date_of_birth, color, temperament, weight_grams,
         size_label, microchip, dietary_notes, special_care, attribute_values, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicAnimal, species.id, breed ? breed.id : null, customBreed, String(input.name || '').trim(),
        sex, input.dateOfBirth || null, input.color || null, input.temperament || null,
        input.weightGrams || null, input.sizeLabel || null, input.microchip || null,
        input.dietaryNotes || null, input.specialCare || null,
        input.attributeValues ? JSON.stringify(input.attributeValues) : null, user.id,
      ],
    );
    await exec(
      connection,
      `INSERT INTO animal_owners (animal_record_id, user_id, organization_id, is_current, current_marker)
       VALUES (?, ?, ?, 1, ?)`,
      [animal.insertId, user.id, org.id, animal.insertId],
    );
    await exec(
      connection,
      `INSERT INTO animal_ownership_history (animal_record_id, to_user_id, note) VALUES (?, ?, 'Record created')`,
      [animal.insertId, user.id],
    );
    const listing = await exec(
      connection,
      `INSERT INTO animal_listings
        (public_id, animal_record_id, organization_id, created_by, purpose, intended_use, quantity, status, title, summary, description,
         price_minor, price_basis, adoption_fee_minor, currency_code, country_code, region_name, city, collection_notes,
         transport_available, health_summary, condition_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicListing, animal.insertId, org.id, user.id, input.purpose, intendedUse, quantity,
        String(input.title || '').trim(), String(input.summary || '').trim(), String(input.description || '').trim(),
        price == null ? null : price.toString(), org.slug === 'petlov' ? 'platform_asking' : 'seller_asking', adoptionFee == null ? null : adoptionFee.toString(),
        currency, country, input.regionName || null, String(input.city || '').trim(),
        input.collectionNotes || null, input.transportAvailable ? 1 : 0, input.healthSummary || null,
        input.conditionNotes || null,
      ],
    );
    await exec(
      connection,
      `INSERT INTO listing_status_history (listing_id, to_status, actor_user_id, note) VALUES (?, 'draft', ?, 'Created')`,
      [listing.insertId, user.id],
    );
  });
  return getByPublicId(publicListing, { includeUnpublished: true });
}

async function changeStatus(connection, listing, to, actorId, note) {
  if (!canTransition(listing.status, to)) {
    throw new AppError(409, 'invalid_transition', 'This listing cannot move to that state.');
  }
  const updated = await exec(
    connection,
    'UPDATE animal_listings SET status = ?, published_at = IF(? = \'published\', CURRENT_TIMESTAMP(3), published_at) WHERE id = ? AND status = ?',
    [to, to, listing.id, listing.status],
  );
  if (!updated.affectedRows) throw new AppError(409, 'conflict', 'The listing changed. Refresh and try again.');
  await exec(
    connection,
    `INSERT INTO listing_status_history (listing_id, from_status, to_status, actor_user_id, note) VALUES (?, ?, ?, ?, ?)`,
    [listing.id, listing.status, to, actorId, note || null],
  );
}

async function loadPlatformListing(publicId) {
  const rows = await query(
    `SELECT l.* FROM animal_listings l JOIN organizations o ON o.id = l.organization_id
     WHERE l.public_id = ? AND o.slug = 'petlov'`, [publicId],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That Loving Hearts Pet listing could not be found.');
  return rows[0];
}

async function listPlatformListings(filters) {
  const scope = "o.slug = 'petlov'";
  if (!filters || filters.paged !== '1') {
    const rows = await query(`${PUBLIC_LISTING_SQL} WHERE ${scope} ORDER BY l.updated_at DESC LIMIT 100`);
    return presentMany(rows);
  }
  const page = Math.max(1, Math.min(100000, parseInt(filters.page,10)||1)), pageSize=20;
  const search=String(filters.search||'').trim().slice(0,120);
  const status=String(filters.status||'all');
  const grouped=await query("SELECT l.status, COUNT(*) AS n FROM animal_listings l JOIN organizations o ON o.id=l.organization_id WHERE "+scope+" GROUP BY l.status");
  const counts=Object.fromEntries(grouped.map(r=>[r.status,Number(r.n)]));
  const group=String(filters.group||'').trim().slice(0,80);
  const where=[scope], params=[];
  if(status==='in_progress')where.push("l.status IN ('reserved','purchase_pending','handover_pending')");
  else if(status!=='all'){where.push('l.status=?');params.push(status)}
  if(group){where.push('s.slug=?');params.push(group)}
  if(search){where.push('(l.title LIKE ? OR a.name LIKE ? OR s.common_name LIKE ? OR b.name LIKE ? OR a.custom_breed LIKE ? OR l.public_id LIKE ? OR l.city LIKE ?)');params.push(...Array(7).fill('%'+search+'%'))}
  const from=" FROM animal_listings l JOIN organizations o ON o.id=l.organization_id JOIN animal_records a ON a.id=l.animal_record_id JOIN animal_species s ON s.id=a.species_id LEFT JOIN animal_breeds b ON b.id=a.breed_id WHERE "+where.join(' AND ');
  const [total]=await query("SELECT COUNT(*) n"+from,params);
  const rows=await query(PUBLIC_LISTING_SQL+" WHERE "+where.join(' AND ')+" ORDER BY l.updated_at DESC,l.id DESC LIMIT "+pageSize+" OFFSET "+((page-1)*pageSize),params);
  const groups=await query(`SELECT s.slug, s.common_name AS name, COUNT(*) AS n
    FROM animal_listings l JOIN organizations o ON o.id=l.organization_id
    JOIN animal_records a ON a.id=l.animal_record_id JOIN animal_species s ON s.id=a.species_id
    WHERE ${scope}${status==='in_progress'?" AND l.status IN ('reserved','purchase_pending','handover_pending')":status!=='all'?' AND l.status=?':''} GROUP BY s.id, s.slug, s.common_name ORDER BY s.common_name`, status==='in_progress'||status==='all'?[]:[status]);
  const [sections]=await query(`SELECT
    (SELECT COUNT(*) FROM animal_listings l JOIN organizations o ON o.id=l.organization_id WHERE o.slug='petlov' AND l.status='published') AS animals,
    (SELECT COUNT(*) FROM products p JOIN organizations o ON o.id=p.organization_id WHERE o.slug='petlov' AND p.is_kit=1 AND p.status='published') AS kits,
    (SELECT COUNT(*) FROM products p JOIN organizations o ON o.id=p.organization_id WHERE o.slug='petlov' AND p.is_kit=0 AND p.status='published') AS supplies`);
  return {rows:await presentMany(rows),counts,total:Number(total.n),page,pageSize,groups:groups.map(item=>({slug:item.slug,name:item.name,count:Number(item.n)})),sections:{animals:Number(sections.animals),kits:Number(sections.kits),supplies:Number(sections.supplies)}};
}
async function getPlatformInventoryListing(id) {
  const rows=await query(PUBLIC_LISTING_SQL+" WHERE l.public_id=? AND o.slug='petlov'",[id]);
  if(!rows.length)throw new AppError(404,'not_found','That Loving Hearts Pet inventory listing could not be found.');
  return (await presentMany(rows))[0];
}

async function publishPlatform(publicId, actor) {
  const listing = await loadPlatformListing(publicId);
  const photos = await query("SELECT COUNT(*) AS total FROM animal_listing_media WHERE listing_id = ? AND kind = 'photo'", [listing.id]);
  if (Number(photos[0]?.total || 0) !== 1) throw new AppError(400, 'photo_required', 'Add one real photograph of this animal before publishing.');
  if (listing.purpose === 'sale' && (!listing.price_minor || BigInt(listing.price_minor) <= 0n)) throw new AppError(400, 'price_required', 'Enter the actual asking price before publishing.');
  await withTransaction(async (connection) => {
    const locked = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [listing.id]);
    let current = locked[0];
    if (current.status === 'draft') {
      await changeStatus(connection, current, 'pending_review', actor.id, 'Prepared in Loving Hearts Pet administration');
      current = { ...current, status: 'pending_review' };
    }
    if (current.status === 'pending_review') {
      await changeStatus(connection, current, 'approved', actor.id, 'Approved by Loving Hearts Pet marketplace administration');
      current = { ...current, status: 'approved' };
    }
    await changeStatus(connection, current, 'published', actor.id, 'Published by Loving Hearts Pet marketplace administration');
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function loadOwnedListing(user, publicId) {
  const rows = await query('SELECT * FROM animal_listings WHERE public_id = ?', [publicId]);
  if (!rows.length) throw new AppError(404, 'not_found', 'That animal listing could not be found.');
  const orgRows = await query('SELECT public_id FROM organizations WHERE id = ?', [rows[0].organization_id]);
  const membership=await requireMember(user.id, orgRows[0].public_id);
  if(!['owner','manager'].includes(membership.member_role))throw new AppError(403,'forbidden','You cannot manage this listing.');
  return rows[0];
}

async function submitListing(user, publicId, { platformManaged = false } = {}) {
  const listing = platformManaged
    ? await loadPlatformListing(publicId)
    : await loadOwnedListing(user, publicId);
  const org = await query('SELECT status FROM organizations WHERE id = ?', [listing.organization_id]);
  if (['suspended', 'closed'].includes(org[0].status)) {
    throw new AppError(403, 'seller_unavailable', 'This business cannot submit listings.');
  }
  const photoRows = await query(
    "SELECT COUNT(*) AS total FROM animal_listing_media WHERE listing_id = ? AND kind = 'photo'",
    [listing.id],
  );
  const photoCount = Number(photoRows[0]?.total || 0);
  if (photoCount < 1) {
    throw new AppError(400, 'photos_required', 'Add one photograph of this animal before submitting.');
  }
  if (photoCount > 1) {
    throw new AppError(400, 'photo_limit', 'A listing uses one photograph.');
  }
  const animal = await query(
    `SELECT a.*, s.microchip_policy, s.min_transfer_age_days, s.commerce_status
     FROM animal_records a JOIN animal_species s ON s.id = a.species_id WHERE a.id = ?`,
    [listing.animal_record_id],
  );
  if (animal[0].commerce_status === 'prohibited') {
    throw new AppError(400, 'species_prohibited', 'This species cannot be listed on Loving Hearts Pet.');
  }
  if (animal[0].microchip_policy === 'required_for_transfer' && !animal[0].microchip) {
    throw new AppError(400, 'microchip_required', 'Add the microchip identification before submitting this listing.');
  }
  const days = ageInDays(animal[0].date_of_birth);
  if (animal[0].date_of_birth && days < animal[0].min_transfer_age_days) {
    throw new AppError(400, 'underage_transfer', 'This animal is below the minimum age Loving Hearts Pet allows for transfer.');
  }
  await withTransaction(async (connection) => {
    await changeStatus(connection, listing, 'pending_review', user.id, 'Submitted for review');
    await notify(connection, {
      userId: user.id,
      kind: 'listing_submitted',
      title: 'Listing submitted',
      body: 'Your listing is waiting for review. It is not public yet.',
      dedupeKey: `listing-submit:${publicId}:${listing.status}`,
    });
    await notifyModerators(connection, {
      kind: 'listing_submitted',
      title: 'A listing is waiting for review',
      body: `${listing.title} was submitted.`,
      dedupeKey: `listing-review:${publicId}`,
      data: { listingId: publicId },
    });
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function moderate(reviewer, publicId, action, note) {
  const map = {
    approve: 'approved',
    request_info: 'information_required',
    reject: 'rejected',
    suspend: 'suspended',
    restore: 'published',
  };
  const to = map[action];
  if (!to) throw new AppError(400, 'invalid_action', 'Choose a valid moderation action.');
  if (['reject', 'request_info'].includes(action) && !String(note || '').trim()) {
    throw new AppError(400, 'note_required', 'Explain what needs to change.');
  }
  const rows = await query('SELECT * FROM animal_listings WHERE public_id = ?', [publicId]);
  if (!rows.length) throw new AppError(404, 'not_found', 'That animal listing could not be found.');
  await withTransaction(async (connection) => {
    const locked = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [rows[0].id]);
    await changeStatus(connection, locked[0], to, reviewer.id, note);
    const owners = await exec(
      connection,
      `SELECT user_id FROM organization_members WHERE organization_id = ? AND status = 'active'`,
      [locked[0].organization_id],
    );
    const messages = {
      approve: ['Listing approved', 'The listing was approved. You can publish it when the animal is ready.'],
      request_info: ['Listing needs a correction', note],
      reject: ['Listing was not approved', note],
      suspend: ['Listing suspended', note || 'This listing was suspended and is no longer public.'],
      restore: ['Listing restored', 'The listing is public again.'],
    };
    const [title, body] = messages[action];
    for (const owner of owners) {
      await notify(connection, {
        userId: owner.user_id,
        kind: `listing_${action}`,
        title,
        body: String(body || '').slice(0, 500),
        dedupeKey: `listing-${action}:${publicId}:${owner.user_id}`,
        data: { listingId: publicId },
      });
    }
    await audit(connection, {
      actorUserId: reviewer.id,
      action: `listing.${action}`,
      entityType: 'animal_listing',
      entityId: publicId,
    });
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function publish(user, publicId) {
  const listing = await loadOwnedListing(user, publicId);
  await withTransaction(async (connection) => {
    const locked = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [listing.id]);
    await changeStatus(connection, locked[0], 'published', user.id, 'Published');
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function reserve(userId, publicId) {
  return withTransaction(async (connection) => {
    const listings = await exec(connection, 'SELECT * FROM animal_listings WHERE public_id = ? FOR UPDATE', [publicId]);
    if (!listings.length || listings[0].status === 'draft') {
      throw new AppError(404, 'not_found', 'That animal listing could not be found.');
    }
    const listing = listings[0];
    if (listing.purpose !== 'sale') {
      throw new AppError(409, 'reservation_not_applicable', 'Adoption and rehoming use an application, not a reservation.');
    }
    const active = await exec(
      connection,
      'SELECT * FROM animal_reservations WHERE active_listing_id = ? FOR UPDATE',
      [listing.id],
    );
    if (active.length) {
      const current = active[0];
      const stillValid = new Date(current.expires_at) > new Date();
      if (stillValid && Number(current.user_id) !== Number(userId)) {
        throw new AppError(409, 'already_reserved', 'This animal is reserved.');
      }
      if (stillValid && Number(current.user_id) === Number(userId)) {
        return { reservationId: current.id, expiresAt: current.expires_at, listingId: publicId };
      }
      await exec(
        connection,
        `UPDATE animal_reservations SET status = 'expired', active_listing_id = NULL WHERE id = ?`,
        [current.id],
      );
      if (listing.status === 'reserved') {
        await exec(connection, `UPDATE animal_listings SET status = 'published' WHERE id = ?`, [listing.id]);
        listing.status = 'published';
      }
    }
    if (listing.status !== 'published') {
      throw new AppError(409, 'unavailable', 'This animal is not available to reserve.');
    }
    const created = await exec(
      connection,
      `INSERT INTO animal_reservations (listing_id, user_id, status, expires_at, active_listing_id)
       VALUES (?, ?, 'active', DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? SECOND), ?)`,
      [listing.id, userId, env.reservationTtlSeconds, listing.id],
    );
    await changeStatus(connection, listing, 'reserved', userId, 'Reserved');
    const saved = await exec(connection, 'SELECT expires_at FROM animal_reservations WHERE id = ?', [created.insertId]);
    await notify(connection,{userId,kind:'reservation',title:'Animal reservation confirmed',body:'Your animal is temporarily reserved. Sign in to see when your reservation expires and complete your purchase if eligible.',dedupeKey:'reservation-created:'+created.insertId});
    return { reservationId: created.insertId, expiresAt: saved[0].expires_at, listingId: publicId };
  });
}

async function addMedia(user, publicId, stored, { platformManaged = false } = {}) {
  const listing = platformManaged
    ? await loadPlatformListing(publicId)
    : await loadOwnedListing(user, publicId);
  if(!stored.mime.startsWith('image/'))throw new AppError(400,'invalid_photo','Upload an animal photograph.');
  if(!platformManaged&&!['draft','information_required','rejected'].includes(listing.status))throw new AppError(409,'listing_locked','Photographs can be changed before review.');
  await withTransaction(async connection=>{
    const [current]=await exec(connection,'SELECT * FROM animal_listings WHERE id=? FOR UPDATE',[listing.id]);
    if(!current||!['draft','information_required','rejected','paused'].includes(current.status)|| (platformManaged&&current.catalogue_media_id!=null))throw new AppError(409,'listing_locked','Photographs can only be added to editable listings.');
    const [existing]=await exec(connection,"SELECT COUNT(*) AS total FROM animal_listing_media WHERE listing_id=? AND kind='photo'",[listing.id]);
    if(Number(existing.total)>=1)throw new AppError(400,'photo_limit','A listing uses one photograph.');
    await exec(connection,"INSERT INTO animal_listing_media (listing_id,storage_key,mime_type,kind) VALUES (?,?,?,'photo')",[listing.id,stored.key,stored.mime]);
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function notifyModerators(connection, payload) {
  const admins = await exec(
    connection,
    `SELECT DISTINCT u.id
     FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE r.is_super = 1 AND u.status = 'active'`,
  );
  for (const admin of admins) {
    await notify(connection, {
      ...payload,
      userId: admin.id,
      dedupeKey: `${payload.dedupeKey}:${admin.id}`,
    });
  }
}

async function presentMany(rows) {
  const media = await mediaFor(rows.map((row) => row.id));
  return rows.map((row) => presentListing(row, media.get(row.id) || []));
}

async function updateListing(user, publicId, input, listingOverride, options = {}) {
  const listing = listingOverride || await loadOwnedListing(user, publicId);
  const allowed = options.platform
    ? ['draft', 'information_required', 'rejected', 'paused', 'published', 'approved', 'pending_review', 'suspended']
    : ['draft', 'information_required', 'rejected', 'paused'];
  if (!allowed.includes(listing.status)) {
    throw new AppError(409, 'listing_locked', ['reserved', 'purchase_pending', 'handover_pending', 'transferred'].includes(listing.status)
      ? 'This animal is in an active transaction. Inventory changes stay with the order.'
      : 'This listing can be edited while it is a draft, paused, published, or returned for changes.');
  }
  await withTransaction(async (connection) => {
    const lockedRows = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [listing.id]);
    let current = lockedRows[0];
    if(!current||!allowed.includes(current.status))throw new AppError(409,'listing_locked','This listing can no longer be edited.');
    if (current.status === 'rejected') {
      await changeStatus(connection, current, 'draft', user.id, 'Reopened after rejection');
      current = { ...current, status: 'draft' };
    }
    const animal = await exec(connection, 'SELECT * FROM animal_records WHERE id = ? FOR UPDATE', [current.animal_record_id]);
    const species = await exec(connection, 'SELECT * FROM animal_species WHERE id = ?', [animal[0].species_id]);
    const next = {
      name: input.name != null ? String(input.name).trim() : animal[0].name,
      sex: input.sex != null ? String(input.sex).toLowerCase() : animal[0].sex,
      dateOfBirth: input.dateOfBirth !== undefined ? input.dateOfBirth || null : animal[0].date_of_birth,
      title: input.title != null ? String(input.title).trim() : current.title,
      summary: input.summary != null ? String(input.summary).trim() : current.summary,
      description: input.description != null ? String(input.description).trim() : current.description,
      city: input.city != null ? String(input.city).trim() : current.city,
      regionName: input.regionName !== undefined ? input.regionName || null : current.region_name,
      healthSummary: input.healthSummary !== undefined ? input.healthSummary || null : current.health_summary,
      vaccinationSummary: input.vaccinationSummary !== undefined ? input.vaccinationSummary || null : current.vaccination_summary,
      collectionNotes: input.collectionNotes !== undefined ? input.collectionNotes || null : current.collection_notes,
      conditionNotes: input.conditionNotes !== undefined ? input.conditionNotes || null : current.condition_notes,
      intendedUse: input.intendedUse || current.intended_use,
      quantity: input.quantity != null ? Math.min(Math.max(Number(input.quantity) || 1, 1), 10000) : Number(current.quantity || 1),
    };
    const uses = ['companion', 'breeding', 'dairy', 'meat', 'poultry', 'working', 'other'];
    if (!uses.includes(next.intendedUse)) throw new AppError(400, 'invalid_use', 'Choose what this animal is offered for.');
    if (!['female', 'male', 'unknown'].includes(next.sex)) throw new AppError(400, 'invalid_sex', 'Choose female, male, or unknown.');
    if (next.name.length < 1 || next.title.length < 3) throw new AppError(400, 'invalid_listing', 'Enter the animal name and a listing title.');
    if (!next.city) throw new AppError(400, 'invalid_location', 'Enter the city where the animal can be collected.');
    await assertWelfare(connection, species[0], { dateOfBirth: next.dateOfBirth }, current.country_code);
    let price = current.price_minor;
    if (input.price != null && current.purpose === 'sale') {
      const currencies = await exec(connection, 'SELECT minor_scale FROM currencies WHERE code = ?', [current.currency_code]);
      price = toMinor(input.price, currencies[0].minor_scale);
      if (price == null || price <= 0n) throw new AppError(400, 'invalid_price', 'Enter a price for this animal.');
      price = price.toString();
    }
    let breedId = animal[0].breed_id;
    let customBreed = animal[0].custom_breed;
    if(Object.hasOwn(input,"breedSlug")||Object.hasOwn(input,"customBreed")){breedId=null;customBreed=parseCustomBreed(input);}
    if (input.breedSlug) {
      const breeds = await exec(connection, 'SELECT id FROM animal_breeds WHERE species_id = ? AND slug = ?', [species[0].id, input.breedSlug]);
      if (!breeds.length) throw new AppError(400, 'invalid_breed', 'Choose a breed or variety for this species.');
      breedId = breeds[0].id;
    }
    await exec(
      connection,
      `UPDATE animal_records SET name = ?, sex = ?, date_of_birth = ?, breed_id = ?, custom_breed = ? WHERE id = ?`,
      [next.name, next.sex, next.dateOfBirth, breedId, customBreed, animal[0].id],
    );
    await exec(
      connection,
      `UPDATE animal_listings
       SET title = ?, summary = ?, description = ?, city = ?, region_name = ?, health_summary = ?,
           vaccination_summary = ?, collection_notes = ?, price_minor = ?, intended_use = ?, quantity = ?,
           condition_notes = ?
       WHERE id = ?`,
      [
        next.title, next.summary, next.description, next.city, next.regionName, next.healthSummary,
        next.vaccinationSummary, next.collectionNotes, price, next.intendedUse, next.quantity,
        next.conditionNotes, current.id,
      ],
    );
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function setAvailability(user, publicId, action) {
  const to = { pause: 'paused', resume: 'published', withdraw: 'withdrawn', sold: 'sold' }[action];
  if (!to) throw new AppError(400, 'invalid_action', 'Choose pause, resume, withdraw, or sold.');
  const listing = await loadOwnedListing(user, publicId);
  await withTransaction(async (connection) => {
    const locked = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [listing.id]);
    await changeStatus(connection, locked[0], to, user.id, action);
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function setPlatformAvailability(publicId, actor, action) {
  const to = { pause: 'paused', resume: 'published', withdraw: 'withdrawn' }[action];
  if (!to) throw new AppError(400, 'invalid_action', 'Choose pause, resume, or withdraw.');
  const listing = await loadPlatformListing(publicId);
  if (['reserved','purchase_pending','handover_pending','transferred'].includes(listing.status)) {
    throw new AppError(409, 'listing_locked', 'This animal is in an active transaction. Inventory changes stay with the order.');
  }
  await withTransaction(async (connection) => {
    const locked = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [listing.id]);
    await changeStatus(connection, locked[0], to, actor.id, `Genuine inventory ${action}`);
  });
  return getByPublicId(publicId, { includeUnpublished: true });
}

async function updatePlatformListing(actor, publicId, input) {
  const listing = await loadPlatformListing(publicId);
  return updateListing(actor, publicId, input, listing, { platform: true });
}

async function listMine(user) {
  const rows = await query(
    `${PUBLIC_LISTING_SQL}
     JOIN organization_members om ON om.organization_id = l.organization_id
     WHERE om.user_id = ? AND om.status = 'active'
     ORDER BY l.updated_at DESC`,
    [user.id],
  );
  const notes = await query(
    `SELECT l.public_id, h.note, h.to_status
     FROM listing_status_history h
     JOIN animal_listings l ON l.id = h.listing_id
     JOIN organization_members om ON om.organization_id = l.organization_id
     WHERE om.user_id = ? AND om.status = 'active' AND h.to_status IN ('approved','rejected','information_required','suspended')
     ORDER BY h.id DESC`,
    [user.id],
  );
  const latest = new Map();
  for (const note of notes) {
    if (!latest.has(note.public_id)) latest.set(note.public_id, note);
  }
  const reservations = await query(
    `SELECT l.public_id AS listingId, r.id AS reservationId, r.expires_at AS expiresAt,
       r.expires_at <= CURRENT_TIMESTAMP(3) AS expired
     FROM animal_reservations r
     JOIN animal_listings l ON l.id=r.active_listing_id
     JOIN organization_members om ON om.organization_id=l.organization_id
     WHERE om.user_id=? AND om.status='active' AND r.status='active' AND l.status='reserved'`,
    [user.id],
  );
  const holds = new Map(reservations.map(r=>[r.listingId,{id:String(r.reservationId),expiresAt:r.expiresAt,expired:Boolean(Number(r.expired))}]));
  const presented = await presentMany(rows);
  return presented.map((listing) => ({
    ...listing,
    moderationNote: latest.get(listing.id)?.note || null,
    moderationStatus: latest.get(listing.id)?.to_status || null,
    reservation: holds.get(listing.id) || null,
  }));
}

async function listForModeration(status) {
  const allowed = ['pending_review', 'information_required', 'approved', 'published', 'suspended', 'rejected', 'paused'];
  const params = [];
  let clause = "l.status IN ('pending_review', 'information_required', 'suspended')";
  if (status && allowed.includes(status)) {
    clause = 'l.status = ?';
    params.push(status);
  }
  const rows = await query(`${PUBLIC_LISTING_SQL} WHERE ${clause} ORDER BY l.updated_at DESC LIMIT 50`, params);
  return presentMany(rows);
}

async function related(publicId) {
  const current = await getByPublicId(publicId);
  const rows = await query(
    `${PUBLIC_LISTING_SQL}
     WHERE l.status = 'published' AND s.slug = ? AND l.public_id <> ?
     ORDER BY l.published_at DESC LIMIT 4`,
    [current.listing.animal.species.slug, publicId],
  );
  return presentMany(rows);
}

async function releaseReservation(userId, publicId) {
  return withTransaction(async (connection) => {
    const listings = await exec(connection, 'SELECT * FROM animal_listings WHERE public_id = ? FOR UPDATE', [publicId]);
    if (!listings.length) throw new AppError(404, 'not_found', 'That animal listing could not be found.');
    const active = await exec(
      connection,
      `SELECT * FROM animal_reservations WHERE listing_id = ? AND user_id = ? AND status = 'active' AND active_listing_id IS NOT NULL FOR UPDATE`,
      [listings[0].id, userId],
    );
    if (!active.length) throw new AppError(404, 'not_found', 'You do not have a reservation for this animal.');
    await exec(connection, `UPDATE animal_reservations SET status = 'cancelled', active_listing_id = NULL, dismissed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [active[0].id]);
    if (listings[0].status === 'reserved') {
      await changeStatus(connection, listings[0], 'published', userId, 'Reservation released');
    }
    return { released: true };
  });
}

async function deleteListing(user, publicId) {
  const listing = await loadOwnedListing(user, publicId);
  if (!['draft', 'rejected', 'withdrawn', 'paused', 'information_required'].includes(listing.status)) {
    throw new AppError(409, 'listing_locked', 'Withdraw the listing before deleting it. Orders keep their history.');
  }
  const sold = await query('SELECT id FROM order_items WHERE listing_id = ? LIMIT 1', [listing.id]);
  if (sold.length) {
    throw new AppError(409, 'history_preserved', 'This listing has orders, so it stays on record.');
  }
  await withTransaction(async (connection) => {
    const packages = await exec(connection, 'SELECT id FROM customer_care_packages WHERE listing_id = ?', [listing.id]);
    for (const pack of packages) {
      await exec(connection, 'DELETE FROM customer_care_package_items WHERE package_id = ?', [pack.id]);
    }
    await exec(connection, 'DELETE FROM customer_care_packages WHERE listing_id = ?', [listing.id]);
    await exec(connection, 'DELETE FROM animal_reservations WHERE listing_id = ?', [listing.id]);
    await exec(connection, 'DELETE FROM animal_listing_media WHERE listing_id = ?', [listing.id]);
    await exec(connection, 'DELETE FROM listing_status_history WHERE listing_id = ?', [listing.id]);
    await exec(connection, 'DELETE FROM wishlist_items WHERE listing_id = ?', [listing.id]);
    await exec(connection, 'DELETE FROM cart_items WHERE listing_id = ?', [listing.id]);
    const applications = await exec(connection, 'SELECT id FROM adoption_applications WHERE listing_id = ?', [listing.id]);
    for (const application of applications) {
      await exec(connection, 'DELETE FROM adoption_agreements WHERE application_id = ?', [application.id]);
    }
    await exec(connection, 'DELETE FROM adoption_applications WHERE listing_id = ?', [listing.id]);
    await exec(connection, 'DELETE FROM transport_bookings WHERE listing_id = ?', [listing.id]);
    await exec(connection, 'DELETE FROM animal_listings WHERE id = ?', [listing.id]);
    const remaining = await exec(connection, 'SELECT id FROM animal_listings WHERE animal_record_id = ?', [listing.animal_record_id]);
    if (!remaining.length) {
      await exec(connection, 'DELETE FROM animal_ownership_history WHERE animal_record_id = ?', [listing.animal_record_id]);
      await exec(connection, 'DELETE FROM animal_owners WHERE animal_record_id = ?', [listing.animal_record_id]);
      await exec(connection, 'DELETE FROM animal_records WHERE id = ?', [listing.animal_record_id]);
    }
  });
  return { deleted: true };
}

async function suggest(term) {
  const q = String(term || '').trim().slice(0, 80);
  if (q.length < 2) return [];
  const rows = await query(
    `SELECT title FROM animal_listings
     WHERE status = 'published' AND (title LIKE ? OR summary LIKE ?)
     ORDER BY published_at DESC LIMIT 8`,
    [`%${q}%`, `%${q}%`],
  );
  return [...new Set(rows.map((row) => row.title))];
}

async function dismissReservation(userId, reservationId) {
  return withTransaction(async (connection) => {
    const rows = await exec(connection, 'SELECT * FROM animal_reservations WHERE id = ? AND user_id = ? FOR UPDATE', [reservationId, userId]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That reservation is not on your account.');
    const reservation = rows[0];
    if (reservation.dismissed_at) return { removed: true };
    if (reservation.status === 'active' && reservation.active_listing_id) {
      const listings = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [reservation.listing_id]);
      await exec(connection, `UPDATE animal_reservations SET status = 'cancelled', active_listing_id = NULL, dismissed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [reservation.id]);
      if (listings[0] && listings[0].status === 'reserved') {
        await changeStatus(connection, listings[0], 'published', userId, 'Reservation released');
      }
      return { removed: true };
    }
    await exec(connection, 'UPDATE animal_reservations SET dismissed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [reservation.id]);
    return { removed: true };
  });
}

async function myReservations(userId) {
  return query(
    `SELECT l.public_id AS listingId, l.title, l.price_minor AS price, l.currency_code AS currency,
            a.name AS animalName, COALESCE(b.name,a.custom_breed) AS breedName, r.expires_at AS expiresAt, r.status
     FROM animal_reservations r
     JOIN animal_listings l ON l.id = r.listing_id
     JOIN animal_records a ON a.id = l.animal_record_id
     LEFT JOIN animal_breeds b ON b.id = a.breed_id
     WHERE r.user_id = ? AND r.status = 'active' AND r.dismissed_at IS NULL
     ORDER BY r.id DESC`,
    [userId],
  );
}

module.exports = {
  browse,
  getByPublicId,
  createListing,
  updateListing,
  submitListing,
  moderate,
  publish,
  publishPlatform,
  setPlatformAvailability,
  updatePlatformListing,
  listPlatformListings,
  getPlatformInventoryListing,
  loadPlatformListing,
  reserve,
  setAvailability,
  deleteListing,
  suggest,
  releaseReservation,
  dismissReservation,
  myReservations,
  addMedia,
  changeStatus,
  listMine,
  listForModeration,
  related,
  notify,
};
