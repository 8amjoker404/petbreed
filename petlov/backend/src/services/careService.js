const {env}=require('../config/env');
const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { ageInDays } = require('../utils/text');
const {billableLines,deliveryPricing}=require('./deliveryPricing');
const {animalDelivery}=require('./animalDelivery');

async function loadListingContext(publicId) {
  const rows = await query(
    `SELECT l.id AS listing_id, l.public_id, l.currency_code, a.breed_id, a.date_of_birth, a.weight_grams,
            a.species_id, s.common_name
     FROM animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     JOIN animal_species s ON s.id = a.species_id
     WHERE l.public_id = ?`,
    [publicId],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That animal listing could not be found.');
  return rows[0];
}

function applicableSql() {
  return `
    SELECT r.*, pc.slug AS category_slug, pc.name AS category_name
    FROM care_requirements r
    LEFT JOIN product_categories pc ON pc.id = r.product_category_id
    WHERE r.species_id = ? AND r.is_active = 1
      AND (r.breed_id IS NULL OR r.breed_id = ?)
      AND (r.min_age_days IS NULL OR r.min_age_days <= ?)
      AND (r.max_age_days IS NULL OR r.max_age_days >= ?)
      AND (r.min_weight_grams IS NULL OR ? IS NULL OR r.min_weight_grams <= ?)
      AND (r.max_weight_grams IS NULL OR ? IS NULL OR r.max_weight_grams >= ?)
      AND (r.experience_level IS NULL OR r.experience_level = ?)
    ORDER BY FIELD(r.tier, 'essential', 'recommended', 'optional', 'professional'), r.id
  `;
}

async function optionsFor(requirement, speciesId) {
  if (!requirement.product_category_id) return [];
  return query(
    `SELECT v.id, v.sku, v.name AS variant_name, v.price_minor, p.public_id AS product_id,
            p.name AS product_name, p.slug, p.currency_code,
            SUM(i.quantity - i.reserved) AS available
     FROM product_variants v
     JOIN products p ON p.id = v.product_id
     JOIN inventory i ON i.variant_id = v.id
     WHERE p.category_id = ? AND p.status = 'published' AND v.status = 'active'
       AND (p.is_sample=0 OR (?=1 AND EXISTS(SELECT 1 FROM care_requirement_products rp WHERE rp.product_id=p.id AND rp.requirement_id=?)))
       AND EXISTS (
         SELECT 1 FROM product_species_compatibility c
         WHERE c.product_id = p.id AND c.species_id = ?
       )
     GROUP BY v.id, v.sku, v.name, v.price_minor, p.public_id, p.name, p.slug, p.currency_code, p.is_kit
     HAVING available > 0
     ORDER BY p.is_kit DESC, v.price_minor`,
    [requirement.product_category_id, !env.isProduction && env.paymentMode==='sandbox' ? 1 : 0, requirement.id, speciesId],
  );
}

function presentRequirement(requirement, options) {
  return {
    code: requirement.code,
    title: requirement.title,
    tier: requirement.tier,
    description: requirement.description,
    evidenceRequired: Boolean(requirement.evidence_required),
    blocksHandover: Boolean(requirement.blocks_handover),
    category: requirement.category_slug ? { slug: requirement.category_slug, name: requirement.category_name } : null,
    service: requirement.service_capability,
    options: options.map((option) => ({
      sku: option.sku,
      name: option.variant_name,
      productName: option.product_name,
      productSlug: option.slug,
      price: String(option.price_minor),
      currency: option.currency_code,
      available: Number(option.available),
    })),
  };
}

async function preview(listingPublicId, experienceLevel) {
  const context = await loadListingContext(listingPublicId);
  const age = ageInDays(context.date_of_birth);
  const ageValue = age == null ? 0 : age;
  const requirements = await query(applicableSql(), [
    context.species_id,
    context.breed_id,
    ageValue,
    ageValue,
    context.weight_grams,
    context.weight_grams,
    context.weight_grams,
    context.weight_grams,
    experienceLevel || 'new',
  ]);
  const groups = { essential: [], recommended: [], optional: [], professional: [] };
  for (const requirement of requirements) {
    const options = await optionsFor(requirement, context.species_id);
    groups[requirement.tier].push(presentRequirement(requirement, options));
  }
  return {
    listingId: listingPublicId,
    species: context.common_name,
    groups,
  };
}

async function savePackage(user, listingPublicId, items, experienceLevel) {
  const context = await loadListingContext(listingPublicId);
  const previewResult = await preview(listingPublicId, experienceLevel || user.experience_level);
  const byCode = new Map();
  for (const group of Object.values(previewResult.groups)) {
    for (const item of group) byCode.set(item.code, item);
  }
  const decisions = new Map((items || []).map((item) => [item.code, item]));
  for (const [code, requirement] of byCode) {
    if (requirement.tier !== 'essential') continue;
    const decision = decisions.get(code) || {decision:'unmet'};
    if (!['purchase','already_owned','unmet'].includes(decision.decision)) throw new AppError(400,'invalid_decision','Choose a valid care option.');
    if (decision.decision === 'already_owned' && requirement.evidenceRequired && !String(decision.evidenceNote || '').trim()) {
      throw new AppError(400, 'evidence_required', `Describe the ${requirement.title.toLowerCase()} you already have.`);
    }
    if (decision.decision === 'purchase') {
      const match = requirement.options.find((option) => option.sku === decision.sku);
      if (!match) {
        throw new AppError(400, 'incompatible_product', `${requirement.title} needs a compatible product that is in stock.`);
      }
    }
  }
  const publicId = uuid();
  await withTransaction(async (connection) => {
    const created = await exec(
      connection,
      `INSERT INTO customer_care_packages (public_id, user_id, listing_id, status) VALUES (?, ?, ?, 'ready')`,
      [publicId, user.id, context.listing_id],
    );
    for (const [code, requirement] of byCode) {
      const decision = decisions.get(code) || { decision: 'unmet' };
      const chosen = decision.decision || 'unmet';
      if (!['purchase', 'already_owned', 'unmet'].includes(chosen)) {
        throw new AppError(400, 'invalid_decision', 'Choose whether to purchase an item or confirm you already have it.');
      }
      let variantId = null;
      if (chosen === 'purchase') {
        if (!requirement.options.some(option => option.sku === decision.sku)) throw new AppError(400,'incompatible_product','Choose a compatible product.');
        const rows = await exec(connection, 'SELECT id FROM product_variants WHERE sku = ?', [decision.sku]);
        if (!rows.length) throw new AppError(400, 'incompatible_product', 'That product is not available.');
        variantId = rows[0].id;
      }
      const requirementRow = await exec(
        connection,
        'SELECT id FROM care_requirements WHERE species_id = ? AND code = ?',
        [context.species_id, code],
      );
      await exec(
        connection,
        `INSERT INTO customer_care_package_items
          (package_id, requirement_id, product_variant_id, decision, evidence_note)
         VALUES (?, ?, ?, ?, ?)`,
        [created.insertId, requirementRow[0].id, variantId, chosen, decision.evidenceNote || null],
      );
    }
  });
  return { id: publicId, status: 'ready', listingId: listingPublicId };
}

async function assertPackageReady(connection, userId, packagePublicId, listingId) {
  const packages = await exec(
    connection,
    `SELECT * FROM customer_care_packages WHERE public_id = ? AND user_id = ? AND listing_id = ? FOR UPDATE`,
    [packagePublicId, userId, listingId],
  );
  if (!packages.length || packages[0].status !== 'ready') {
    throw new AppError(400, 'care_package_required', 'Confirm the care requirements before checkout.');
  }
  const items = await exec(
    connection,
    `SELECT i.*, r.title, r.tier, v.price_minor, v.id AS variant_id, p.organization_id, p.name, p.currency_code, p.is_sample, p.category_id
     FROM customer_care_package_items i
     JOIN care_requirements r ON r.id = i.requirement_id
     LEFT JOIN product_variants v ON v.id = i.product_variant_id
     LEFT JOIN products p ON p.id = v.product_id
     WHERE i.package_id = ? AND i.decision = 'purchase'`,
    [packages[0].id],
  );
  return { packageRow: packages[0], purchaseItems: items };
}

async function checkoutPackage(user, publicId, country=user.country_code, delivery={}) {
  const rows=await query(`SELECT cp.id,cp.status,l.public_id AS listingId,l.price_minor AS price,l.currency_code AS currency,a.name,a.weight_grams,a.species_id,l.country_code,l.region_name,l.city,l.transport_available,r.expires_at AS expiresAt
    FROM customer_care_packages cp JOIN animal_listings l ON l.id=cp.listing_id
    JOIN animal_records a ON a.id=l.animal_record_id
    JOIN animal_reservations r ON r.listing_id=l.id AND r.user_id=cp.user_id AND r.status='active' AND r.expires_at>CURRENT_TIMESTAMP(3)
    WHERE cp.public_id=? AND cp.user_id=? AND cp.status='ready' AND l.status='reserved'`,[publicId,user.id]);
  if(!rows.length) throw new AppError(409,'checkout_expired','Your reservation is no longer active. Return to the listing to prepare again.');
  const row=rows[0];
  const items=await query(`SELECT r.title,i.decision,p.name AS productName,v.price_minor AS price,p.currency_code AS currency,p.category_id,v.id AS variant_id
    FROM customer_care_package_items i JOIN care_requirements r ON r.id=i.requirement_id
    LEFT JOIN product_variants v ON v.id=i.product_variant_id LEFT JOIN products p ON p.id=v.product_id
    WHERE i.package_id=? AND (i.decision IN ('purchase','already_owned') OR r.tier='essential')`,[row.id]);
  const purchases=items.filter(i=>i.decision==='purchase'&&i.price!=null).map(i=>({variantId:i.variant_id,categoryId:i.category_id,shippingRequired:true,unitPrice:i.price,quantity:1}));
  const billable=await billableLines(query,purchases);
  const included=new Set(billable.map(i=>String(i.variantId)));

  const transport=await animalDelivery(query,row,{countryCode:country,city:String(delivery.city||''),region:String(delivery.region||'')},row.currency,delivery.mode||'collection');
  const pricing=await deliveryPricing(query,[{unitPrice:row.price,quantity:1,shippingRequired:false},...billable],country,row.currency,delivery.address||null,transport.amount||0);
  if(!transport.available)pricing.amountDue=null;
  else if(pricing.amountDue!==null)pricing.amountDue=String(BigInt(pricing.amountDue)+BigInt(transport.amount));
  return {listingId:row.listingId,name:row.name,price:String(row.price),currency:row.currency,expiresAt:row.expiresAt,...pricing,transport,transportOffered:Boolean(Number(row.transport_available)),items:items.map(i=>({title:i.title,decision:i.decision,productName:i.productName,price:i.price==null?null:String(i.price),currency:i.currency,includedInKit:i.decision==='purchase'&&!included.has(String(i.variant_id))}))};
}
module.exports = { checkoutPackage, preview, savePackage, assertPackageReady, loadListingContext };
