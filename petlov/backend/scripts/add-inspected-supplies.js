/**
 * Adds supplies whose photographs were inspected and are not already in the shop.
 * It does not delete listings, reassign animals, or republish archived sample-care rows.
 */
const { query, pool } = require('../src/config/db');
const { uuid } = require('../src/utils/cryptoBox');

const NOTE = 'Demonstration asking price. A current retail quotation was not recorded for this listing. Dimensions that are not visible in the source photograph are not stated.';
const DELIVERY = 'Demonstration stock. Sandbox checkout only. This is not a live carrier quote.';

const SPECIALIST = {
  'covered-cat-litter-tray': 'lena-moreau',
  'open-plastic-litter-tray': 'lena-moreau',
  'striped-nylon-dog-lead': 'mara-ellison',
  'plastic-pet-travel-crate': 'north-end-pet-supply',
  'concrete-livestock-water-trough': 'nora-lindgren',
  'plastic-field-water-trough': 'nora-lindgren',
  'fluval-fx6-canister-filter': 'benito-alvarez',
  'eheim-classic-canister-filter': 'benito-alvarez',
  'aquarium-filter-sponge': 'benito-alvarez',
  'glass-rodent-enclosure': 'jonah-hale',
  'ceramic-heat-emitter': 'samir-haddad',
  'round-hay-bales': 'nora-lindgren',
  'covered-horse-saddle': 'patrick-reilly',
  'horse-grooming-tools': 'patrick-reilly',
  'wooden-dandy-brushes': 'patrick-reilly',
  'carpeted-cat-tree': 'lena-moreau',
  'wooden-rabbit-hutch': 'jonah-hale',
  'dog-arrival-kit': 'mara-ellison',
  'cat-litter-kit': 'lena-moreau',
  'horse-grooming-and-saddle-kit': 'patrick-reilly',
  'pasture-water-and-hay-kit': 'nora-lindgren',
  'stainless-steel-feeding-bowl': 'north-end-pet-supply',
  'printed-plastic-cat-bowls': 'lena-moreau',
  'wooden-guinea-pig-hutch': 'jonah-hale',
  'sipper-water-bottle': 'jonah-hale',
  'fleece-ferret-hammock': 'ruth-okonkwo',
  'chinchilla-dust-bath': 'ruth-okonkwo',
  'wooden-pigeon-loft': 'helen-cho',
  'solid-wooden-running-wheel': 'jonah-hale',
  'backyard-chicken-coop': 'nora-lindgren',
  'wooden-poultry-nest-boxes': 'nora-lindgren',
  'covered-cattle-feeder': 'nora-lindgren',
  'round-bale-feeder-ring': 'nora-lindgren',
  'bolster-dog-bed': 'mara-ellison',
  'guinea-pig-arrival-kit': 'jonah-hale',
  'ferret-comfort-kit': 'ruth-okonkwo',
  'hamster-habitat-kit': 'jonah-hale',
  'chicken-housing-kit': 'nora-lindgren',
  'dog-rest-and-bowl-kit': 'mara-ellison',
  'cattle-yard-kit': 'nora-lindgren',
  'rabbit-arrival-kit': 'jonah-hale',
  'small-bird-care-kit': 'helen-cho',
  'large-bird-care-kit': 'helen-cho',
  'freshwater-care-kit': 'benito-alvarez',
  'marine-filter-kit': 'benito-alvarez',
  'chinchilla-care-kit': 'ruth-okonkwo',
  'small-mammal-feeding-kit': 'ruth-okonkwo',
  'chicken-care-kit': 'nora-lindgren',
  'dog-walk-kit': 'mara-ellison',
  'cat-settling-kit': 'lena-moreau',
  'horse-pad-kit': 'patrick-reilly',
  'timothy-hay': 'jonah-hale',
  'v-dog-vegetarian-kibble': 'mara-ellison',
  'royal-canin-siamese-kibble': 'lena-moreau',
  'parrot-seed-mix': 'helen-cho',
  'mealworms': 'samir-haddad',
  'rumewite-energy-block': 'nora-lindgren',
  'dog-feeding-kit': 'mara-ellison',
  'cat-feeding-kit': 'lena-moreau',
  'bird-seed-kit': 'helen-cho',
  'small-pet-hay-kit': 'jonah-hale',
  'cattle-feed-kit': 'nora-lindgren',
  'seed-bell': 'helen-cho',
  'dried-mealworms': 'samir-haddad',
  'reptile-care-kit': 'samir-haddad',
};

const PRODUCTS = [
  {
    slug: 'pvc-chicken-feeder',
    name: 'PVC chicken feeder',
    category: 'farm',
    species: ['chicken', 'silkie-chicken'],
    seller: 'nora-lindgren',
    price: 1800,
    file: 'pvc-chicken-feeder.jpg',
    materials: 'PVC pipe and fittings, as shown.',
    usage: 'A chicken is standing beside the feeder. The pipe is marked as not for pressure. Capacity is not recorded. This is a dry-feed tube, not a drinker, and it is not sized for geese, turkeys, or quail.',
    credit: { source: 'https://www.flickr.com/photos/11921146@N03/4436519654', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Rachel Tayse' },
  },
  {
    slug: 'submersible-aquarium-heater',
    name: 'Submersible aquarium heater',
    category: 'aquariums',
    species: 'freshwater-fish',
    seller: 'benito-alvarez',
    price: 2200,
    file: 'submersible-aquarium-heater.jpg',
    materials: 'Glass heater tube with suction cups and a power lead, as shown.',
    usage: 'The source title names Hopar. Wattage and the aquarium volume it can heat are not readable. Use it fully submerged with a thermostat. It is not a UVB lamp or a marine protein skimmer.',
    credit: { source: 'https://www.flickr.com/photos/98760644@N06/14615464647', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/', author: 'Home Garden Labs' },
  },
  {
    slug: 'gex-aquarium-air-pump',
    name: 'GEX aquarium air pump',
    category: 'aquariums',
    species: 'freshwater-fish',
    seller: 'benito-alvarez',
    price: 2800,
    file: 'gex-aquarium-air-pump.jpg',
    materials: 'Boxed air pump, as shown.',
    package: 'The box is labelled GEX Silent Force. Airline and an air stone are not visible as separate items.',
    usage: 'The photograph shows the retail box. Output volume and the number of outlets are printed on the box in Japanese and are not restated here. This is an air pump, not a canister filter.',
    credit: { source: 'https://www.flickr.com/photos/7940758@N07/52235693048', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'MIKI Yoshihito' },
  },
  {
    slug: 'mesh-dog-harness',
    name: 'Mesh dog harness',
    category: 'collars',
    species: 'dogs',
    seller: 'mara-ellison',
    price: 2400,
    file: 'mesh-dog-harness.jpg',
    materials: 'Mesh harness with webbing and plastic buckles, as shown.',
    package: 'One harness. The photograph shows several harnesses laid out together; the others are not included.',
    usage: 'Chest size and the dog it fits are not recorded. Fit it so two fingers slide under the straps. It is not a collar or a tie-out.',
    credit: { source: 'https://www.flickr.com/photos/78428166@N00/5521385349', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Tobyotter' },
  },
  {
    slug: 'ceramic-dog-bowl',
    name: 'Ceramic dog bowl',
    category: 'feeding',
    species: 'dogs',
    seller: 'north-end-pet-supply',
    price: 1200,
    file: 'ceramic-dog-bowl.jpg',
    materials: 'Ceramic bowl, as shown.',
    usage: 'The kibble in the photograph is not included. Diameter is not recorded. This is a separate bowl from the stainless steel feeding bowl.',
    credit: { source: 'https://www.flickr.com/photos/27503925@N00/48331634', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/', author: 'JnL' },
  },
  {
    slug: 'cuttlebone',
    name: 'Cuttlebone',
    category: 'feeding',
    species: ['african-grey-parrot', 'budgerigar', 'canary', 'cockatiel', 'conure', 'finch', 'lovebird'],
    seller: 'helen-cho',
    price: 400,
    file: 'cuttlebone.jpg',
    materials: 'Cuttlebone, as shown.',
    usage: 'Offer it as a calcium source and a beak-conditioning surface. The photograph is a close view of one bone. A cage, perch, and seed are not included.',
    credit: { source: 'https://www.flickr.com/photos/39136124@N00/8295004075', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Paul and Jill' },
  },
  {
    slug: 'small-wire-parakeet-cage',
    name: 'Small wire parakeet cage',
    category: 'enclosures',
    species: ['budgerigar', 'canary', 'finch', 'lovebird'],
    seller: 'helen-cho',
    price: 4500,
    file: 'small-wire-parakeet-cage.jpg',
    materials: 'Wire cage with a plastic base, as shown.',
    usage: 'A budgerigar is inside the cage in the photograph. The toys and the perch are part of that setup and are not a measured package. Bar spacing and floor area are not recorded. This is a small cage, not a flight aviary, and it is not a pigeon loft.',
    credit: { source: 'https://www.flickr.com/photos/26674120@N04/2739878988', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: "Josiah's Animal flick,r Photos" },
  },
  {
    slug: 'large-wire-parakeet-cage',
    name: 'Large wire parakeet cage',
    category: 'enclosures',
    species: ['budgerigar', 'cockatiel', 'conure', 'lovebird'],
    seller: 'helen-cho',
    price: 12000,
    file: 'large-wire-parakeet-cage.jpg',
    materials: 'Large wire cage with wooden perches, as shown.',
    usage: 'Seed is scattered on the cage floor in the photograph and is not included. Bar spacing and floor area are not recorded, so check them before a smaller bird uses it. This is not an African grey aviary or a pigeon loft.',
    credit: { source: 'https://www.flickr.com/photos/26674120@N04/2739878902', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: "Josiah's Animal flick,r Photos" },
  },
  {
    slug: 'leather-saddle-pad',
    name: 'Saddle pad',
    category: 'equestrian',
    species: ['appaloosa', 'arabian-horse', 'friesian-horse', 'horse', 'quarter-horse', 'connemara-pony', 'dartmoor-pony', 'pony', 'shetland-pony'],
    seller: 'patrick-reilly',
    price: 6500,
    file: 'leather-saddle-pad.jpg',
    materials: 'Saddle pad with a light-coloured binding, as shown.',
    usage: 'The photograph shows the pad under a saddle on a horse. The horse, rider, and saddle are not included. The pad carries a Maryland National Capital Park Police patch. Size and the horse it fits are not recorded.',
    credit: { source: 'https://www.flickr.com/photos/22620970@N04/7291569286', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/', author: 'mdfriendofhillary' },
  },
  {
    slug: 'raised-guinea-pig-hutch',
    name: 'Raised wooden guinea pig hutch',
    category: 'enclosures',
    species: 'guinea-pigs',
    seller: 'jonah-hale',
    price: 16000,
    file: 'raised-guinea-pig-hutch.jpg',
    materials: 'Timber hutch on legs, with a wire run and a solid door, as shown.',
    usage: 'This is a different hutch from the garden hutch already listed. Floor area, ramp, and weather cover are not recorded. A hutch is not a complete living space by itself.',
    credit: { source: 'https://www.flickr.com/photos/64226949@N00/8055841113', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Jimee, Jackie, Tom & Asha' },
  },
];

async function speciesFor(value) {
  if (Array.isArray(value)) return value;
  const rows = await query(
    `SELECT s.slug FROM animal_species s
     JOIN animal_categories c ON c.id = s.category_id
     WHERE s.commerce_status = 'permitted' AND c.slug = ?
     ORDER BY s.slug`,
    [value],
  );
  if (!rows.length) throw new Error(`No permitted species in ${value}`);
  return rows.map((row) => row.slug);
}

async function main() {
  const [org] = await query("SELECT id FROM organizations WHERE slug = 'petlov'");
  const [warehouse] = await query('SELECT id FROM warehouses WHERE organization_id = ? ORDER BY id LIMIT 1', [org.id]);
  const categories = await query('SELECT id, slug FROM product_categories');
  const categoryId = new Map(categories.map((row) => [row.slug, row.id]));
  const speciesRows = await query("SELECT id, slug FROM animal_species WHERE commerce_status = 'permitted'");
  const speciesId = new Map(speciesRows.map((row) => [row.slug, row.id]));
  const sellers = await query('SELECT id, slug FROM demonstration_sellers');
  const sellerId = new Map(sellers.map((row) => [row.slug, row.id]));

  for (const product of PRODUCTS) {
    SPECIALIST[product.slug] = product.seller;
    const existing = await query('SELECT id FROM products WHERE slug = ?', [product.slug]);
    if (existing.length) continue;
    const slugs = await speciesFor(product.species);
    const result = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, materials_text, package_contents, delivery_note, usage_note)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'published', 'USD', 1, 'none', 1, 0, ?, ?, ?, ?)`,
      [uuid(), product.slug, org.id, categoryId.get(product.category), product.name, `${product.name}. ${NOTE}`, product.materials || null, product.package || null, DELIVERY, product.usage],
    );
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Standard', ?, 'active')",
      [result.insertId, `PL-${product.slug}`.slice(0, 64).toUpperCase(), product.price],
    );
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 40, 0)', [variant.insertId, warehouse.id]);
    await query(
      'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, 0, ?, ?, ?, ?)',
      [result.insertId, `/media/supplies/catalogue/${product.file}`, 'image/jpeg', product.credit.source, product.credit.license, product.credit.licenseUrl, product.credit.author],
    );
    for (const slug of slugs) {
      const id = speciesId.get(slug);
      if (!id) throw new Error(`Unknown species ${slug}`);
      await query('INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [result.insertId, id]);
    }
    const requirements = await query(
      `SELECT id FROM care_requirements WHERE species_id IN (${slugs.map(() => '?').join(',')}) AND product_category_id = ? AND is_active = 1`,
      [...slugs.map((slug) => speciesId.get(slug)), categoryId.get(product.category)],
    );
    for (const requirement of requirements) {
      await query('INSERT IGNORE INTO care_requirement_products (requirement_id, product_id) VALUES (?, ?)', [requirement.id, result.insertId]);
    }
  }

  const published = await query("SELECT id, slug FROM products WHERE status = 'published' AND is_sample = 1 ORDER BY slug");
  const missing = published.filter((product) => !SPECIALIST[product.slug]).map((product) => product.slug);
  if (missing.length) throw new Error(`No specialist for ${missing.join(', ')}`);
  const petlovCount = Math.round(published.length * 0.4);
  const holding = new Map();
  for (const product of published) holding.set(SPECIALIST[product.slug], (holding.get(SPECIALIST[product.slug]) || 0) + 1);
  const petlovProducts = new Set();
  for (const product of published) {
    if (petlovProducts.size >= petlovCount) break;
    const owner = SPECIALIST[product.slug];
    if (holding.get(owner) <= 1) continue;
    holding.set(owner, holding.get(owner) - 1);
    petlovProducts.add(product.slug);
  }
  if (petlovProducts.size !== petlovCount) throw new Error(`Petlov share is ${petlovProducts.size}, expected ${petlovCount}`);
  for (const product of published) {
    const slug = petlovProducts.has(product.slug) ? 'petlov' : SPECIALIST[product.slug];
    await query('UPDATE products SET demonstration_seller_id = ? WHERE id = ?', [sellerId.get(slug), product.id]);
  }
  const split = await query(
    `SELECT d.slug, COUNT(*) n FROM products p
     JOIN demonstration_sellers d ON d.id = p.demonstration_seller_id
     WHERE p.status = 'published' GROUP BY d.slug ORDER BY n, d.slug`,
  );
  const uncovered = await query(
    `SELECT s.slug FROM animal_species s
     WHERE s.commerce_status = 'permitted'
       AND NOT EXISTS (SELECT 1 FROM product_species_compatibility c JOIN products p ON p.id = c.product_id AND p.status = 'published' WHERE c.species_id = s.id)
     ORDER BY s.slug`,
  );
  console.log(JSON.stringify({ published: published.length, petlov: petlovCount, independent: published.length - petlovCount, split, uncovered: uncovered.map((row) => row.slug) }, null, 2));
  await pool.end();
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
