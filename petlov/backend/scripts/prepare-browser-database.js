/**
 * Builds a disposable database for browser tests. It does not read or write
 * the customer database.
 */
const crypto = require('crypto');
const mysql = require('mysql2/promise');

process.env.DATABASE_URL = process.env.PETLOV_BROWSER_DATABASE_URL
  || 'mysql://petlov:petlov_dev_password@127.0.0.1:3306/petlov_browser';

function uuid() {
  return crypto.randomUUID();
}

async function clearIsolatedRateLimits() {
  const raw = process.env.REDIS_URL || '';
  let database = '';
  try {
    database = new URL(raw).pathname;
  } catch (error) {
    return;
  }
  if (database !== '/1') return;
  const Redis = require('ioredis');
  const redis = new Redis(raw, { maxRetriesPerRequest: 1, connectTimeout: 1000 });
  await redis.flushdb();
  await redis.quit();
}

async function main() {
  await clearIsolatedRateLimits();
  const root = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    password: 'petlov_root_dev',
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  });
  await root.query('DROP DATABASE IF EXISTS petlov_browser');
  await root.query('CREATE DATABASE petlov_browser CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  await root.query("GRANT ALL PRIVILEGES ON petlov_browser.* TO 'petlov'@'%'");
  await root.end();

  const { migrate } = require('./migrate');
  await migrate();
  const { seed } = require('./seed');
  await seed();

  const { query, pool } = require('../src/config/db');
  const admin = await query('SELECT id FROM users WHERE email = ?', [process.env.ADMIN_EMAIL]);
  if (!admin.length) throw new Error('The browser database has no administrator.');
  const category = await query("SELECT id FROM animal_categories WHERE slug = 'small-mammals'");
  await query(
    `INSERT INTO animal_species
      (category_id, slug, common_name, scientific_name, commerce_status, min_transfer_age_days, microchip_policy, care_summary, housing_summary)
     VALUES (?, 'gerbil', 'Mongolian gerbil', 'Meriones unguiculatus', 'permitted', 0, 'optional', 'A gerbil needs company, chew material and a deep substrate.', 'A secure enclosure with a solid floor.')`,
    [category[0].id],
  );
  const species = await query("SELECT id FROM animal_species WHERE slug = 'gerbil'");
  const org = await query(
    `INSERT INTO organizations
      (public_id, owner_user_id, name, slug, kind, status, verification_status, country_code, city)
     VALUES (?, ?, 'Petlov', 'petlov', 'platform', 'active', 'approved', 'US', 'Austin')`,
    [uuid(), admin[0].id],
  );
  await query(
    `INSERT INTO organization_members (organization_id, user_id, member_role, status) VALUES (?, ?, 'owner', 'active')`,
    [org.insertId, admin[0].id],
  );
  for (let index = 1; index <= 49; index += 1) {
    const animal = await query(
      `INSERT INTO animal_records (public_id, species_id, name, sex, date_of_birth, created_by)
       VALUES (?, ?, ?, 'female', '2025-06-01', ?)`,
      [uuid(), species[0].id, `Fern ${String(index).padStart(2, '0')}`, admin[0].id],
    );
    const listing = await query(
      `INSERT INTO animal_listings
        (public_id, animal_record_id, organization_id, created_by, purpose, intended_use, quantity,
         status, title, summary, description, price_minor, price_basis, currency_code, country_code, city, published_at)
       VALUES (?, ?, ?, ?, 'sale', 'companion', 1, 'published', ?, ?, ?, 2500, 'platform_asking', 'USD', 'US', 'Austin', CURRENT_TIMESTAMP(3))`,
      [
        uuid(), animal.insertId, org.insertId, admin[0].id,
        `Fern ${String(index).padStart(2, '0')} · Mongolian gerbil`,
        'A female Mongolian gerbil in the isolated browser fixture.',
        'This fixture exists only in the browser-test database.',
      ],
    );
    await query(
      `INSERT INTO animal_listing_media (listing_id, storage_key, mime_type, kind) VALUES (?, 'catalogue/gerbil-1.jpg', 'image/jpeg', 'photo')`,
      [listing.insertId],
    );
  }
  const warehouse = await query(
    "INSERT INTO warehouses (organization_id, name, country_code, city) VALUES (?, 'Browser supplies', 'US', 'Austin')",
    [org.insertId],
  );
  const [feeding] = await query("SELECT id FROM product_categories WHERE slug = 'feeding'");
  async function supply(slug, name, price) {
    const product = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, name, description, status, currency_code, shipping_required, regulated_class, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, 'published', 'USD', 1, 'none', 1)`,
      [uuid(), slug, org.insertId, feeding.id, name, `${name}. Demonstration stock for the isolated browser test.`],
    );
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Standard', ?, 'active')",
      [product.insertId, `PL-${slug}`.slice(0, 64).toUpperCase(), price],
    );
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 40, 0)', [variant.insertId, warehouse.insertId]);
    await query(
      "INSERT INTO product_media (product_id, storage_key, mime_type, sort_order) VALUES (?, ?, 'image/jpeg', 0)",
      [product.insertId, '/media/supplies/catalogue/stainless-steel-feeding-bowl.jpg'],
    );
    await query('INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [product.insertId, species[0].id]);
    return { productId: product.insertId, variantId: variant.insertId };
  }
  const bowl = await supply('browser-steel-bowl', 'Browser steel bowl', 1400);
  const bottle = await supply('browser-sipper-bottle', 'Browser sipper bottle', 800);
  const kit = await query(
    `INSERT INTO products (public_id, slug, organization_id, category_id, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, package_contents)
     VALUES (?, 'browser-small-pet-kit', ?, ?, 'Browser small pet kit', 'Demonstration kit for the isolated browser test.', 'published', 'USD', 1, 'none', 1, 1, 'Browser steel bowl; Browser sipper bottle')`,
    [uuid(), org.insertId, feeding.id],
  );
  const kitVariant = await query(
    "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, 'PL-KIT-BROWSER-SMALL-PET-KIT', 'Kit', 2200, 'active')",
    [kit.insertId],
  );
  await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 20, 0)', [kitVariant.insertId, warehouse.insertId]);
  await query(
    "INSERT INTO product_media (product_id, storage_key, mime_type, sort_order) VALUES (?, '/media/supplies/catalogue/guinea-pig-arrival-kit.jpg', 'image/jpeg', 0)",
    [kit.insertId],
  );
  await query('INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [kit.insertId, species[0].id]);
  await query('INSERT INTO product_kit_components (kit_variant_id, component_variant_id, quantity) VALUES (?, ?, 1), (?, ?, 1)', [kitVariant.insertId, bowl.variantId, kitVariant.insertId, bottle.variantId]);
  const requirement = await query(
    `INSERT INTO care_requirements (species_id, code, title, tier, description, product_category_id, evidence_required, blocks_handover)
     VALUES (?, 'water', 'Water bottle', 'essential', 'A sipper bottle for the gerbil fixture.', ?, 0, 0)`,
    [species[0].id, feeding.id],
  );
  await query('INSERT INTO care_requirement_products (requirement_id, product_id) VALUES (?, ?)', [requirement.insertId, bottle.productId]);
  const total = await query("SELECT COUNT(*) AS total FROM animal_listings WHERE status = 'published'");
  console.log(JSON.stringify({ database: 'petlov_browser', publishedFixtures: Number(total[0].total), supplies: 3 }));
  await pool.end();
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
