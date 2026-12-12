const fs = require('fs');
const path = require('path');
const { query, pool } = require('../src/config/db');
const { uuid } = require('../src/utils/cryptoBox');
require('../src/config/env');

const photoDir = path.join(__dirname, '../../frontend/public/media/supplies/catalogue');
const credits = JSON.parse(fs.readFileSync(path.join(photoDir, 'credits.json'), 'utf8'));
Object.assign(credits, {
  'modkat-cat-litter-box-white-by-modko': { file: 'modkat-cat-litter-box-white-by-modko.jpg', source: 'https://commons.wikimedia.org/wiki/File:Modkat_Cat_Litter_Box_White_by_Modko.jpg', license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0', author: 'ModProducts LLC.' },
  'fresh-cat-litter': { file: 'fresh-cat-litter.jpg', source: 'https://commons.wikimedia.org/wiki/File:Fresh_cat_litter.JPG', license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0', author: 'CambridgeBayWeather' },
  'livestock-water-trough-geograph-org-uk-7440775': { file: 'livestock-water-trough-geograph-org-uk-7440775.jpg', source: 'https://commons.wikimedia.org/wiki/File:Livestock_water_trough_-_geograph.org.uk_-_7440775.jpg', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', author: 'Geograph' },
  'fluval-fx6-canister-filter': { file: 'fluval-fx6-canister-filter.jpg', source: 'https://commons.wikimedia.org/wiki/File:Fluval_FX6_Canister_Filter.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', author: 'Wikimedia Commons contributor' },
  'aquarium-sponge-filter-foam-1': { file: 'aquarium-sponge-filter-foam-1.jpg', source: 'https://commons.wikimedia.org/wiki/File:Aquarium_Sponge_Filter_foam_1.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', author: 'Wikimedia Commons contributor' },
});

const SELLERS = [
  { slug: 'petlov', name: 'Petlov', kind: 'Marketplace', specialty: 'Demonstration catalogue', city: 'Portland', platform: 1, note: 'Petlov lists this demonstration item directly. Checkout stays in sandbox.' },
  { slug: 'mara-ellison', name: 'Mara Ellison', kind: 'Pet owner', specialty: 'Dogs', city: 'Portland', platform: 0, note: 'Demonstration seller profile. Not a verified business and not a record of real sales.' },
  { slug: 'lena-moreau', name: 'Lena Moreau', kind: 'Pet owner', specialty: 'Cats', city: 'Charleston', platform: 0, note: 'Demonstration seller profile. Not a verified business and not a record of real sales.' },
  { slug: 'jonah-hale', name: 'Jonah Hale', kind: 'Independent breeder', specialty: 'Rabbits, guinea pigs and hamsters', city: 'Louisville', platform: 0, note: 'Demonstration seller profile. Not a verified business and not a record of real sales.' },
  { slug: 'north-end-pet-supply', name: 'North End Pet Supply', kind: 'Pet supply shop', specialty: 'Dogs and cats', city: 'Ann Arbor', platform: 0, note: 'Demonstration shop profile. Not a verified business and not a record of real sales.' },
  { slug: 'ruth-okonkwo', name: 'Ruth Okonkwo', kind: 'Small animal specialist', specialty: 'Ferrets and other small mammals', city: 'Austin', platform: 0, note: 'Demonstration seller profile. Not a verified business and not a record of real sales.' },
  { slug: 'helen-cho', name: 'Helen Cho', kind: 'Bird specialist', specialty: 'Cage birds', city: 'Savannah', platform: 0, note: 'Demonstration seller profile. Not a verified business and not a record of real sales.' },
  { slug: 'benito-alvarez', name: 'Alvarez Aquatics', kind: 'Aquatic specialist', specialty: 'Freshwater and marine aquariums', city: 'Santa Fe', platform: 0, note: 'Demonstration shop profile. Not a verified business and not a record of real sales.' },
  { slug: 'samir-haddad', name: 'Samir Haddad', kind: 'Reptile keeper', specialty: 'Reptiles', city: 'Tucson', platform: 0, note: 'Demonstration seller profile. Not a verified business and not a record of real sales.' },
  { slug: 'patrick-reilly', name: 'Patrick Reilly', kind: 'Equestrian supplier', specialty: 'Horses and ponies', city: 'Boise', platform: 0, note: 'Demonstration seller profile. Not a verified business and not a record of real sales.' },
  { slug: 'nora-lindgren', name: 'Lindgren Farm & Feed', kind: 'Agricultural supplier', specialty: 'Livestock, poultry and camelids', city: 'Omaha', platform: 0, note: 'Demonstration shop profile. Not a verified business and not a record of real sales.' },
];

const CATEGORY_SELLERS = {
  dogs: ['mara-ellison', 'north-end-pet-supply'],
  cats: ['lena-moreau', 'north-end-pet-supply'],
  rabbits: ['jonah-hale'],
  'guinea-pigs': ['jonah-hale'],
  hamsters: ['jonah-hale'],
  ferrets: ['ruth-okonkwo'],
  'small-mammals': ['ruth-okonkwo'],
  birds: ['helen-cho'],
  'freshwater-fish': ['benito-alvarez'],
  'marine-fish': ['benito-alvarez'],
  reptiles: ['samir-haddad'],
  horses: ['patrick-reilly'],
  ponies: ['patrick-reilly'],
  cattle: ['nora-lindgren'],
  sheep: ['nora-lindgren'],
  goats: ['nora-lindgren'],
  poultry: ['nora-lindgren'],
  'other-domestic': ['nora-lindgren'],
};

const NOTE = 'Demonstration asking price. A current retail quotation was not recorded for this listing. Dimensions that are not visible in the source photograph are not stated.';
const DELIVERY = 'Demonstration stock. Sandbox checkout only. This is not a live carrier quote.';

const PRODUCTS = [
  { slug: 'covered-cat-litter-tray', name: 'Covered cat litter tray', brand: 'Modkat', model: null, category: 'hygiene', groups: ['cats'], seller: 'lena-moreau', price: 8900, photo: 'modkat-cat-litter-box-white-by-modko', package: 'One covered litter tray, as shown.', usage: 'Keep it somewhere the cat can reach quietly. Empty soiled litter regularly. This listing does not set a cleaning schedule for a particular cat.', age: 'Interior size is not recorded. Confirm the cat can turn around inside.' },
  { slug: 'open-plastic-litter-tray', name: 'Open plastic litter tray', brand: null, model: null, category: 'hygiene', groups: ['cats'], seller: 'lena-moreau', price: 1800, photo: 'fresh-cat-litter', package: 'One open plastic tray. The photograph shows it filled with clay litter.', usage: 'Use a litter the cat already accepts. Scoop soiled material daily.', age: 'Rim height is not recorded.' },
  { slug: 'striped-nylon-dog-lead', name: 'Striped nylon dog lead', brand: null, model: null, category: 'collars', groups: ['dogs'], seller: 'mara-ellison', price: 1400, photo: 'ppd-leash-pinkgreenstripes', materials: 'Nylon webbing with a metal snap hook, as shown.', usage: 'Clip it to a collar or harness that already fits. Do not tie a dog out and leave it unattended.', age: 'Length and breaking strain are not recorded.' },
  { slug: 'plastic-pet-travel-crate', name: 'Plastic pet travel crate', brand: null, model: null, category: 'transport', groups: ['dogs', 'cats'], seller: 'north-end-pet-supply', price: 6400, photo: 'dogtainers-pet-transport-clipper-cat-cage-plastic-travel-crate-labelled', materials: 'Moulded plastic with a metal door, as shown.', usage: 'The animal should be able to stand and turn. Airline acceptance is not stated.', age: 'Interior dimensions are not recorded. The freight labels in the photograph belong to that shipment, not to this listing.' },
  { slug: 'concrete-livestock-water-trough', name: 'Concrete livestock water trough', brand: null, model: null, category: 'farm', groups: ['cattle', 'sheep', 'goats', 'horses', 'ponies', 'other-domestic'], seller: 'nora-lindgren', price: 22000, photo: 'livestock-water-trough-geograph-org-uk-7440775', materials: 'Cast concrete, as shown.', usage: 'Site it where animals can drink without crowding a gateway. Empty and scrub it when the water fouls. A trough does not replace a checked water supply in freezing weather.', age: 'Capacity is not recorded. Suitable where the animal can reach the water comfortably.' },
  { slug: 'plastic-field-water-trough', name: 'Plastic field water trough', brand: null, model: null, category: 'farm', groups: ['sheep', 'goats', 'other-domestic'], seller: 'nora-lindgren', price: 4500, photo: 'a-water-trough-for-livestock-geograph-org-uk-4137848', materials: 'Plastic trough with a supply pipe, as shown.', usage: 'Keep the inlet clear and tip out fouled water. The photograph shows an outdoor trough in use.', age: 'Capacity is not recorded.' },
  { slug: 'fluval-fx6-canister-filter', name: 'Fluval FX6 canister filter', brand: 'Fluval', model: 'FX6', category: 'aquariums', groups: ['freshwater-fish'], seller: 'benito-alvarez', price: 24900, photo: 'fluval-fx6-canister-filter', usage: 'The model name is taken from the unit in the photograph. Flow rate and recommended aquarium volume are not recorded here. Follow the manufacturer instructions supplied with a purchased unit.', age: 'Not a marine protein skimmer.' },
  { slug: 'eheim-classic-canister-filter', name: 'Eheim canister filter', brand: 'Eheim', model: 'Type 2011', category: 'aquariums', groups: ['freshwater-fish', 'marine-fish'], seller: 'benito-alvarez', price: 8900, photo: 'eheim-type-2011-pump-101101993-4232', usage: 'The model is taken from the source file title for this photograph. Flow rate and aquarium volume are not recorded. Confirm it suits the aquarium before use.', age: 'Suitability for a reef system is not recorded.' },
  { slug: 'aquarium-filter-sponge', name: 'Aquarium filter sponge', brand: null, model: null, category: 'aquariums', groups: ['freshwater-fish', 'marine-fish'], seller: 'benito-alvarez', price: 1200, photo: 'aquarium-sponge-filter-foam-1', materials: 'Open-cell filter foam, as shown.', usage: 'Rinse it in removed tank water. This is a sponge, not a complete filter.', age: 'Cut size is not recorded.' },
  { slug: 'glass-rodent-enclosure', name: 'Glass rodent enclosure', brand: null, model: null, category: 'enclosures', groups: ['hamsters'], seller: 'jonah-hale', price: 15900, photo: 'finished-hamster-habitat-project', materials: 'Glass tank with a ventilated wooden lid, as shown. Furnishings in the photograph are part of that setup.', usage: 'A hamster is visible in the source photograph. Bar spacing and floor area are not measured here. Check the species care guide before using it for another rodent.', age: 'Floor area is not recorded. Do not use a wheel with gaps that can trap a foot.' },
  { slug: 'ceramic-heat-emitter', name: 'Ceramic heat emitter', brand: null, model: null, category: 'terrariums', groups: ['reptiles'], seller: 'samir-haddad', price: 2400, photo: 'ampoule-céramique-infrarouge-1', materials: 'Ceramic bulb with a screw base, as shown.', usage: 'Wattage is not printed in the photograph. Use it in a rated ceramic fixture with a thermostat. It produces heat without visible light.', age: 'Not a UVB lamp. It does not replace species-specific heating or lighting.' },
  { slug: 'round-hay-bales', name: 'Round hay bales', brand: null, model: null, category: 'food', groups: ['horses', 'ponies', 'cattle', 'sheep', 'goats', 'other-domestic'], seller: 'nora-lindgren', price: 3500, photo: 'field-of-hay-bales-omeo', package: 'The photograph shows round bales in a field. Bale weight is not recorded.', usage: 'Hay analysis, weed content and cutting date are not recorded. Introduce new forage gradually. This is forage, not a complete diet for every animal.', age: 'Not a formulated pellet or milk replacer.' },
  { slug: 'covered-horse-saddle', name: 'Covered horse saddle', brand: null, model: null, category: 'equestrian', groups: ['horses', 'ponies'], seller: 'patrick-reilly', price: 18000, photo: 'afghan-horse-saddle-at-the-cia-museum-in-2022', materials: 'Textile-covered saddle with a stirrup, as shown.', usage: 'The photograph is a museum example. Seat size, tree width and the horse it would fit are not recorded. Have a saddle checked on the horse before it is ridden.', age: 'Not described as new tack.' },
  { slug: 'horse-grooming-tools', name: 'Horse grooming tools', brand: null, model: null, category: 'grooming', groups: ['horses', 'ponies'], seller: 'patrick-reilly', price: 4200, photo: 'horsegroomingtools', package: 'The photograph shows body brushes, a rubber curry, a mane comb, a sponge, a hoof pick and a spray bottle together.', usage: 'Brush in the direction of the coat and pick feet out before riding or turnout. The spray bottle label is visible in the photograph; this listing does not sell that brand as a separate product.', age: 'Suitable for horses and ponies that are already handled for grooming.' },
  { slug: 'wooden-dandy-brushes', name: 'Wooden dandy brushes', brand: null, model: null, category: 'grooming', groups: ['horses', 'ponies'], seller: 'patrick-reilly', price: 1800, photo: 'dandybrushes', materials: 'Two wooden-backed brushes, as shown.', package: 'Two brushes.', usage: 'Use the stiffer brush to lift dried mud, then a softer brush. Do not scrub broken skin.', age: 'For handled horses and ponies.' },
  { slug: 'carpeted-cat-tree', name: 'Carpeted cat tree', brand: null, model: null, category: 'toys', groups: ['cats'], seller: 'lena-moreau', price: 7500, photo: 'scratching-post', materials: 'Carpeted posts and platforms, as shown.', usage: 'Stand it where it cannot tip. The photograph does not show a wall fixing.', age: 'Height and weight limit are not recorded.' },
  { slug: 'wooden-rabbit-hutch', name: 'Wooden rabbit hutch', brand: null, model: null, category: 'enclosures', groups: ['rabbits'], seller: 'jonah-hale', price: 24000, photo: 'rabbit-in-hutch', materials: 'Timber hutch with a wire-mesh front, as shown.', usage: 'A rabbit is visible inside the hutch in the source photograph. Floor area and winter shelter are not measured. A hutch of this kind is not, by itself, a complete living space for every rabbit.', age: 'Internal dimensions are not recorded. Confirm the rabbit can lie stretched out and stand.' },
];

const KITS = [
  { slug: 'dog-arrival-kit', name: 'Dog arrival kit', category: 'transport', groups: ['dogs'], seller: 'mara-ellison', photo: 'dogtainers-pet-transport-clipper-cat-cage-plastic-travel-crate-labelled', parts: ['striped-nylon-dog-lead', 'plastic-pet-travel-crate'], usage: 'The photograph shows the travel crate. The lead is included and has its own photograph. This kit does not include food, a bed, identification or veterinary care.' },
  { slug: 'cat-litter-kit', name: 'Cat litter kit', category: 'hygiene', groups: ['cats'], seller: 'lena-moreau', photo: 'modkat-cat-litter-box-white-by-modko', parts: ['covered-cat-litter-tray', 'open-plastic-litter-tray'], usage: 'The photograph shows the covered tray. An open tray is included. Litter, food and a carrier are not included. A litter kit does not meet every need of a particular cat.' },
  { slug: 'horse-grooming-and-saddle-kit', name: 'Horse grooming and saddle kit', category: 'equestrian', groups: ['horses', 'ponies'], seller: 'patrick-reilly', photo: 'horsegroomingtools', parts: ['horse-grooming-tools', 'covered-horse-saddle'], usage: 'The photograph shows the grooming tools. The saddle is the museum example listed separately. This kit does not include a bridle, rug or feed, and it does not confirm that the saddle fits a particular horse.' },
  { slug: 'pasture-water-and-hay-kit', name: 'Pasture water and hay kit', category: 'farm', groups: ['cattle', 'sheep', 'goats', 'horses', 'ponies', 'other-domestic'], seller: 'nora-lindgren', photo: 'livestock-water-trough-geograph-org-uk-7440775', parts: ['concrete-livestock-water-trough', 'round-hay-bales'], usage: 'The photograph shows the concrete trough. Hay is included as the round bales on their own listing. This is not a complete diet or a housing plan.' },
];

const CAMELIDS = new Set(['alpaca', 'llama', 'donkey', 'camel']);
function animalsFor(item, speciesByCategory) {
  return item.groups.flatMap((group) => speciesByCategory.get(group) || [])
    .filter((animal) => animal.category !== 'other-domestic' || CAMELIDS.has(animal.slug));
}
function plain(value) {
  return String(value || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim().slice(0, 240);
}

function creditFor(photo) {
  return credits[photo] || Object.values(credits).find((item) => item.file && item.file.startsWith(photo));
}

async function main() {
  const backup = path.join(__dirname, '../../backups', `petlov-before-supply-catalogue-${new Date().toISOString().slice(0, 10)}.json`);
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  const snapshot = {
    products: await query('SELECT id, slug, status, organization_id, is_sample FROM products'),
    variants: await query('SELECT id, product_id, sku, price_minor, status FROM product_variants'),
    listings: await query('SELECT id, public_id, status, organization_id, catalogue_media_id FROM animal_listings'),
  };
  fs.writeFileSync(backup, JSON.stringify(snapshot));

  const [org] = await query("SELECT id FROM organizations WHERE slug = 'petlov'");
  let [warehouse] = await query('SELECT id FROM warehouses WHERE organization_id = ? ORDER BY id LIMIT 1', [org.id]);
  if (!warehouse) {
    await query("INSERT INTO warehouses (organization_id, name, country_code, city) VALUES (?, 'Demonstration supplies', 'US', 'Portland')", [org.id]);
    [warehouse] = await query('SELECT id FROM warehouses WHERE organization_id = ? ORDER BY id DESC LIMIT 1', [org.id]);
  }
  const speciesRows = await query(`SELECT s.id, s.slug, c.slug AS category FROM animal_species s JOIN animal_categories c ON c.id = s.category_id WHERE s.commerce_status = 'permitted'`);
  const speciesByCategory = new Map();
  for (const row of speciesRows) {
    if (!speciesByCategory.has(row.category)) speciesByCategory.set(row.category, []);
    speciesByCategory.get(row.category).push(row);
  }
  const categories = await query('SELECT id, slug FROM product_categories');
  const categoryId = new Map(categories.map((row) => [row.slug, row.id]));

  for (const seller of SELLERS) {
    await query(
      `INSERT INTO demonstration_sellers (public_id, slug, name, kind, specialty, city, is_platform, demonstration_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), kind = VALUES(kind), specialty = VALUES(specialty), city = VALUES(city), is_platform = VALUES(is_platform), demonstration_note = VALUES(demonstration_note)`,
      [uuid(), seller.slug, seller.name, seller.kind, seller.specialty, seller.city, seller.platform, seller.note],
    );
  }
  const sellerRows = await query('SELECT id, slug FROM demonstration_sellers');
  const sellerId = new Map(sellerRows.map((row) => [row.slug, row.id]));

  await query("UPDATE products SET status = 'archived' WHERE slug LIKE 'sample-care-%' AND status = 'published'");

  const slugs = [...PRODUCTS, ...KITS].map((item) => item.slug);
  const existing = await query(`SELECT id FROM products WHERE slug IN (${slugs.map(() => '?').join(',')})`, slugs);
  if (existing.length) {
    const ids = existing.map((row) => row.id);
    const marks = ids.map(() => '?').join(',');
    const variants = await query(`SELECT id FROM product_variants WHERE product_id IN (${marks})`, ids);
    if (variants.length) {
      const variantMarks = variants.map(() => '?').join(',');
      const variantIds = variants.map((row) => row.id);
      await query(`DELETE FROM product_kit_components WHERE kit_variant_id IN (${variantMarks}) OR component_variant_id IN (${variantMarks})`, [...variantIds, ...variantIds]);
      await query(`DELETE FROM cart_items WHERE variant_id IN (${variantMarks})`, variantIds);
      await query(`DELETE FROM inventory WHERE variant_id IN (${variantMarks})`, variantIds);
    }
    await query(`DELETE FROM care_requirement_products WHERE product_id IN (${marks})`, ids);
    await query(`DELETE FROM product_species_compatibility WHERE product_id IN (${marks})`, ids);
    await query(`DELETE FROM product_media WHERE product_id IN (${marks})`, ids);
    await query(`DELETE FROM product_variants WHERE product_id IN (${marks})`, ids);
    await query(`DELETE FROM products WHERE id IN (${marks})`, ids);
  }

  const variantBySlug = new Map();
  const ordered = [...PRODUCTS].sort((a, b) => a.slug.localeCompare(b.slug));
  const petlovProductCount = Math.round(ordered.length * 0.4);
  for (const [index, product] of ordered.entries()) {
    const credit = creditFor(product.photo);
    if (!credit || !fs.existsSync(path.join(photoDir, credit.file))) throw new Error(`Missing photograph for ${product.slug}`);
    const sellerSlug = index < petlovProductCount ? 'petlov' : product.seller;
    const description = `${product.name}. ${NOTE}`;
    const result = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, demonstration_seller_id, model_name, dimensions_text, capacity_text, materials_text, package_contents, age_size_note, delivery_note, usage_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'published', 'USD', 1, 'none', 1, 0, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)`,
      [uuid(), product.slug, org.id, categoryId.get(product.category), product.brand, product.name, description, sellerId.get(sellerSlug), product.model, product.materials || null, product.package || null, product.age || null, DELIVERY, product.usage],
    );
    const productId = result.insertId;
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Standard', ?, 'active')",
      [productId, `PL-${product.slug}`.slice(0, 64).toUpperCase(), product.price],
    );
    variantBySlug.set(product.slug, variant.insertId);
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 40, 0)', [variant.insertId, warehouse.id]);
    await query(
      'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, 0, ?, ?, ?, ?)',
      [productId, `/media/supplies/catalogue/${credit.file}`, 'image/jpeg', credit.source, plain(credit.license).slice(0, 120), plain(credit.licenseUrl).slice(0, 300), plain(credit.author)],
    );
    const species = animalsFor(product, speciesByCategory);
    for (const animal of species) {
      await query('INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [productId, animal.id]);
    }
    if (species.length) {
      const requirements = await query(
        `SELECT id FROM care_requirements WHERE species_id IN (${species.map(() => '?').join(',')}) AND product_category_id = ? AND is_active = 1`,
        [...species.map((animal) => animal.id), categoryId.get(product.category)],
      );
      for (const requirement of requirements) {
        await query('INSERT IGNORE INTO care_requirement_products (requirement_id, product_id) VALUES (?, ?)', [requirement.id, productId]);
      }
    }
  }

  const kitList = [...KITS].sort((a, b) => a.slug.localeCompare(b.slug));
  const petlovKitCount = Math.round(kitList.length * 0.4);
  for (const [index, kit] of kitList.entries()) {
    const credit = creditFor(kit.photo);
    const parts = await query(
      `SELECT v.id, v.price_minor, p.name FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.slug IN (${kit.parts.map(() => '?').join(',')})`,
      kit.parts,
    );
    const price = parts.reduce((sum, part) => sum + Number(part.price_minor), 0);
    const sellerSlug = index < petlovKitCount ? 'petlov' : kit.seller;
    const contents = parts.map((part) => part.name).join('; ');
    const result = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, demonstration_seller_id, package_contents, delivery_note, usage_note)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'published', 'USD', 1, 'none', 1, 1, ?, ?, ?, ?)`,
      [uuid(), kit.slug, org.id, categoryId.get(kit.category), kit.name, `${kit.name}. The price is the sum of the included products. ${NOTE}`, sellerId.get(sellerSlug), contents, DELIVERY, kit.usage],
    );
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Kit', ?, 'active')",
      [result.insertId, `PL-KIT-${kit.slug}`.slice(0, 64).toUpperCase(), price],
    );
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 20, 0)', [variant.insertId, warehouse.id]);
    await query(
      'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, 0, ?, ?, ?, ?)',
      [result.insertId, `/media/supplies/catalogue/${credit.file}`, 'image/jpeg', credit.source, plain(credit.license).slice(0, 120), plain(credit.licenseUrl).slice(0, 300), plain(credit.author)],
    );
    for (const part of parts) {
      await query('INSERT INTO product_kit_components (kit_variant_id, component_variant_id, quantity) VALUES (?, ?, 1)', [variant.insertId, part.id]);
    }
    const species = animalsFor(kit, speciesByCategory);
    for (const animal of species) {
      await query('INSERT IGNORE INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [result.insertId, animal.id]);
    }
  }

  const animals = await query(
    `SELECT l.id, l.public_id, c.slug AS category
     FROM animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     JOIN animal_species s ON s.id = a.species_id
     JOIN animal_categories c ON c.id = s.category_id
     WHERE l.catalogue_media_id IS NOT NULL AND l.status = 'published'
     ORDER BY l.public_id`,
  );
  const petlovAnimals = Math.round(animals.length * 0.4);
  for (const [index, animal] of animals.entries()) {
    const pool = CATEGORY_SELLERS[animal.category] || ['nora-lindgren'];
    const slug = index < petlovAnimals ? 'petlov' : pool[index % pool.length];
    await query('UPDATE animal_listings SET demonstration_seller_id = ? WHERE id = ?', [sellerId.get(slug), animal.id]);
  }

  const animalReport = await query(
    `SELECT d.slug, d.is_platform, COUNT(*) n
     FROM animal_listings l JOIN demonstration_sellers d ON d.id = l.demonstration_seller_id
     WHERE l.status = 'published' AND l.catalogue_media_id IS NOT NULL
     GROUP BY d.slug, d.is_platform`,
  );
  const productReport = await query(
    `SELECT d.slug, d.is_platform, COUNT(*) n
     FROM products p JOIN demonstration_sellers d ON d.id = p.demonstration_seller_id
     WHERE p.status = 'published' GROUP BY d.slug, d.is_platform`,
  );
  const published = await query("SELECT COUNT(*) n FROM products WHERE status = 'published'");
  const photos = await query("SELECT COUNT(DISTINCT storage_key) photos, COUNT(DISTINCT product_id) products FROM product_media m JOIN products p ON p.id = m.product_id WHERE p.status = 'published'");
  const kits = await query("SELECT COUNT(*) n FROM products WHERE status = 'published' AND is_kit = 1");
  const awaiting = await query("SELECT COUNT(*) n FROM products WHERE slug LIKE 'sample-care-%' AND status = 'archived'");
  const covered = await query(
    `SELECT COUNT(DISTINCT s.id) n FROM animal_species s
     JOIN product_species_compatibility c ON c.species_id = s.id
     JOIN products p ON p.id = c.product_id AND p.status = 'published'
     WHERE s.commerce_status = 'permitted'`,
  );
  const report = {
    backup,
    publishedProducts: Number(published[0].n),
    productsWithPhotographs: Number(photos[0].products),
    uniquePhotographs: Number(photos[0].photos),
    awaitingPhotographs: Number(awaiting[0].n),
    starterKits: Number(kits[0].n),
    speciesWithACompatibleProduct: Number(covered[0].n),
    permittedSpecies: speciesRows.length,
    animals: animalReport,
    products: productReport,
  };
  console.log(JSON.stringify(report, null, 2));
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
