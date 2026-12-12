/**
 * Adds photographed care kits and inspected feeds.
 * Additive: existing slugs are left in place. Animals are not reassigned.
 */
const fs = require('fs');
const path = require('path');
const { query, pool } = require('../src/config/db');
const { uuid } = require('../src/utils/cryptoBox');

const NOTE = 'Demonstration asking price. A current retail quotation was not recorded for this listing. Dimensions that are not visible in the source photograph are not stated.';
const DELIVERY = 'Demonstration stock. Sandbox checkout only. This is not a live carrier quote.';
const KIT_NOTE = 'The photograph shows the included items together. It is not manufacturer packaging. A kit does not meet every welfare need of a particular animal.';

const SPECIALIST = {
  'covered-cat-litter-tray': 'lena-moreau', 'open-plastic-litter-tray': 'lena-moreau', 'striped-nylon-dog-lead': 'mara-ellison',
  'plastic-pet-travel-crate': 'north-end-pet-supply', 'concrete-livestock-water-trough': 'nora-lindgren', 'plastic-field-water-trough': 'nora-lindgren',
  'fluval-fx6-canister-filter': 'benito-alvarez', 'eheim-classic-canister-filter': 'benito-alvarez', 'aquarium-filter-sponge': 'benito-alvarez',
  'glass-rodent-enclosure': 'jonah-hale', 'ceramic-heat-emitter': 'samir-haddad', 'round-hay-bales': 'nora-lindgren',
  'covered-horse-saddle': 'patrick-reilly', 'horse-grooming-tools': 'patrick-reilly', 'wooden-dandy-brushes': 'patrick-reilly',
  'carpeted-cat-tree': 'lena-moreau', 'wooden-rabbit-hutch': 'jonah-hale', 'dog-arrival-kit': 'mara-ellison', 'cat-litter-kit': 'lena-moreau',
  'horse-grooming-and-saddle-kit': 'patrick-reilly', 'pasture-water-and-hay-kit': 'nora-lindgren', 'stainless-steel-feeding-bowl': 'north-end-pet-supply',
  'printed-plastic-cat-bowls': 'lena-moreau', 'wooden-guinea-pig-hutch': 'jonah-hale', 'sipper-water-bottle': 'jonah-hale',
  'fleece-ferret-hammock': 'ruth-okonkwo', 'chinchilla-dust-bath': 'ruth-okonkwo', 'wooden-pigeon-loft': 'helen-cho',
  'solid-wooden-running-wheel': 'jonah-hale', 'backyard-chicken-coop': 'nora-lindgren', 'wooden-poultry-nest-boxes': 'nora-lindgren',
  'covered-cattle-feeder': 'nora-lindgren', 'round-bale-feeder-ring': 'nora-lindgren', 'bolster-dog-bed': 'mara-ellison',
  'guinea-pig-arrival-kit': 'jonah-hale', 'ferret-comfort-kit': 'ruth-okonkwo', 'hamster-habitat-kit': 'jonah-hale',
  'chicken-housing-kit': 'nora-lindgren', 'dog-rest-and-bowl-kit': 'mara-ellison', 'cattle-yard-kit': 'nora-lindgren',
  'pvc-chicken-feeder': 'nora-lindgren', 'submersible-aquarium-heater': 'benito-alvarez', 'gex-aquarium-air-pump': 'benito-alvarez',
  'mesh-dog-harness': 'mara-ellison', 'ceramic-dog-bowl': 'north-end-pet-supply', 'cuttlebone': 'helen-cho',
  'small-wire-parakeet-cage': 'helen-cho', 'large-wire-parakeet-cage': 'helen-cho', 'leather-saddle-pad': 'patrick-reilly',
  'raised-guinea-pig-hutch': 'jonah-hale',
};

const KITS = [
  { slug: 'rabbit-arrival-kit', name: 'Rabbit arrival kit', category: 'enclosures', species: 'rabbits', seller: 'jonah-hale', file: 'rabbit-arrival-kit.jpg', parts: ['wooden-rabbit-hutch', 'sipper-water-bottle', 'stainless-steel-feeding-bowl'], usage: 'Hutch, sipper bottle, and steel bowl. Bedding, hay, and a companion are not included.' },
  { slug: 'small-bird-care-kit', name: 'Small bird care kit', category: 'enclosures', species: ['budgerigar', 'canary', 'finch', 'lovebird'], seller: 'helen-cho', file: 'small-bird-care-kit.jpg', parts: ['small-wire-parakeet-cage', 'cuttlebone'], usage: 'Small wire cage and one cuttlebone. Seed, perches beyond the cage shown, and a flight aviary are not included. Not for cockatiels, conures, African greys, or pigeons.' },
  { slug: 'large-bird-care-kit', name: 'Large parakeet care kit', category: 'enclosures', species: ['budgerigar', 'cockatiel', 'conure', 'lovebird'], seller: 'helen-cho', file: 'large-bird-care-kit.jpg', parts: ['large-wire-parakeet-cage', 'cuttlebone'], usage: 'Larger wire cage and one cuttlebone. Bar spacing is not recorded. Not an African grey aviary or a pigeon loft.' },
  { slug: 'freshwater-care-kit', name: 'Freshwater aquarium care kit', category: 'aquariums', species: 'freshwater-fish', seller: 'benito-alvarez', file: 'freshwater-care-kit.jpg', parts: ['submersible-aquarium-heater', 'gex-aquarium-air-pump', 'aquarium-filter-sponge'], usage: 'Heater, boxed air pump, and filter sponge. The tank, water, and fish food are not included. Not for marine aquariums.' },
  { slug: 'marine-filter-kit', name: 'Marine filter kit', category: 'aquariums', species: 'marine-fish', seller: 'benito-alvarez', file: 'marine-filter-kit.jpg', parts: ['eheim-classic-canister-filter', 'aquarium-filter-sponge'], usage: 'Canister filter and sponge. Salt mix, a protein skimmer, and live rock are not included. The heater in the freshwater kit is not part of this kit.' },
  { slug: 'chinchilla-care-kit', name: 'Chinchilla care kit', category: 'hygiene', species: ['chinchilla'], seller: 'ruth-okonkwo', file: 'chinchilla-care-kit.jpg', parts: ['chinchilla-dust-bath', 'sipper-water-bottle', 'stainless-steel-feeding-bowl'], usage: 'Dust bath, sipper bottle, and steel bowl. Hay, pellets, and an enclosure are not included. Dust is not a substitute for water.' },
  { slug: 'small-mammal-feeding-kit', name: 'Small mammal feeding kit', category: 'feeding', species: ['gerbil', 'fancy-mouse', 'fancy-rat', 'degu', 'hedgehog', 'sugar-glider'], seller: 'ruth-okonkwo', file: 'small-mammal-feeding-kit.jpg', parts: ['sipper-water-bottle', 'stainless-steel-feeding-bowl'], usage: 'Sipper bottle and steel bowl only. Food, bedding, and housing are not included. Hamsters and chinchillas have their own kits.' },
  { slug: 'chicken-care-kit', name: 'Chicken care kit', category: 'farm', species: ['chicken', 'silkie-chicken'], seller: 'nora-lindgren', file: 'chicken-care-kit.jpg', parts: ['backyard-chicken-coop', 'wooden-poultry-nest-boxes', 'pvc-chicken-feeder'], usage: 'Coop, nest boxes, and a PVC feeder. A drinker, feed, and fencing are not included. Not sized for geese, turkeys, quail, or guinea fowl.' },
  { slug: 'dog-walk-kit', name: 'Dog walk kit', category: 'collars', species: 'dogs', seller: 'mara-ellison', file: 'dog-walk-kit.jpg', parts: ['mesh-dog-harness', 'striped-nylon-dog-lead'], usage: 'One mesh harness and one nylon lead. A collar, tie-out, and identification tag are not included. The harness photograph shows several harnesses; this kit includes one.' },
  { slug: 'cat-settling-kit', name: 'Cat settling kit', category: 'enclosures', species: 'cats', seller: 'lena-moreau', file: 'cat-settling-kit.jpg', parts: ['carpeted-cat-tree', 'printed-plastic-cat-bowls'], usage: 'Carpeted tree and printed bowls. Litter, food, and a carrier are not included.' },
  { slug: 'horse-pad-kit', name: 'Saddle pad and brush kit', category: 'equestrian', species: ['horse', 'quarter-horse', 'arabian-horse', 'friesian-horse', 'appaloosa', 'pony', 'shetland-pony', 'connemara-pony', 'dartmoor-pony'], seller: 'patrick-reilly', file: 'horse-pad-kit.jpg', parts: ['leather-saddle-pad', 'wooden-dandy-brushes'], usage: 'Saddle pad and dandy brushes. The saddle, horse, and rider are not included.' },
  { slug: 'dog-feeding-kit', name: 'Dog feeding kit', category: 'food', species: 'dogs', seller: 'mara-ellison', file: 'dog-feeding-kit.jpg', parts: ['v-dog-vegetarian-kibble', 'ceramic-dog-bowl'], usage: 'One bag of vegetarian kibble and one bowl. The food photograph shows two bags. Kibble pictured in the bowl is part of that source photograph and is not a second bag.' },
  { slug: 'cat-feeding-kit', name: 'Cat feeding kit', category: 'food', species: 'cats', seller: 'lena-moreau', file: 'cat-feeding-kit.jpg', parts: ['royal-canin-siamese-kibble', 'printed-plastic-cat-bowls'], usage: 'One bag of breed kibble and the printed bowls. The bag is torn in the photograph, and that source photo carries a watermark.' },
  { slug: 'bird-seed-kit', name: 'Bird seed kit', category: 'food', species: ['african-grey-parrot', 'budgerigar', 'cockatiel', 'conure', 'lovebird'], seller: 'helen-cho', file: 'bird-seed-kit.jpg', parts: ['parrot-seed-mix', 'cuttlebone'], usage: 'Loose parrot seed and one cuttlebone. Not a canary or finch mix, and not a sealed retail bag.' },
  { slug: 'small-pet-hay-kit', name: 'Small pet hay kit', category: 'food', species: 'hay', seller: 'jonah-hale', file: 'small-pet-hay-kit.jpg', parts: ['timothy-hay', 'stainless-steel-feeding-bowl'], usage: 'Timothy hay and a steel bowl. The hay photograph includes a watermark. Hay is not a complete diet.' },
  { slug: 'cattle-feed-kit', name: 'Cattle feed kit', category: 'farm', species: 'cattle', seller: 'nora-lindgren', file: 'cattle-feed-kit.jpg', parts: ['rumewite-energy-block', 'covered-cattle-feeder'], usage: 'One 22.5 kg energy block and a covered cattle feeder. The block label also names sheep, but this feeder is the cattle feeder already listed. Sheep are not assigned to this kit.' },
  { slug: 'reptile-care-kit', name: 'Insect-eating lizard kit', category: 'terrariums', species: ['bearded-dragon', 'leopard-gecko'], seller: 'samir-haddad', file: 'reptile-care-kit.jpg', parts: ['ceramic-heat-emitter', 'dried-mealworms'], usage: 'A ceramic heat emitter and dried mealworms. A vivarium, UVB light, and water are not included. Not for snakes, tortoises, or uromastyx.' },
];

const FEEDS = [
  {
    slug: 'timothy-hay',
    name: 'Timothy hay',
    category: 'food',
    species: 'hay',
    seller: 'jonah-hale',
    price: 1600,
    file: 'timothy-hay.jpg',
    materials: 'Dried timothy hay in a labelled bag, as shown.',
    usage: 'The bag is labelled Choppy Timothy Hay. The source photograph includes a watermark. This is dried grass hay, not pellets, and it is not a complete diet.',
    credit: { source: 'https://www.flickr.com/photos/44557393@N00/8008253498', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/', author: 'iamraincrystal' },
  },
  {
    slug: 'v-dog-vegetarian-kibble', name: 'Vegetarian dog kibble', category: 'food', species: 'dogs', seller: 'mara-ellison', price: 6800, file: 'v-dog-vegetarian-kibble.jpg',
    materials: 'Bagged dry kibble, as shown.',
    usage: 'The bag is labelled V-dog complete vegetarian dog food, adult crunchy nuggets. The photograph shows two bags; this listing is one bag. The source title says 66 lb, which is not clear on the bag, so the weight is not stated. This is not a veterinary diet.',
    credit: { source: 'https://www.flickr.com/photos/49503029034@N01/1076085000', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'moria' },
  },
  {
    slug: 'royal-canin-siamese-kibble', name: 'Siamese adult cat kibble', category: 'food', species: 'cats', seller: 'lena-moreau', price: 4200, file: 'royal-canin-siamese-kibble.jpg',
    materials: 'Bagged dry kibble, as shown.',
    usage: 'The bag is labelled Royal Canin Adult Siamese, feline breed nutrition, for cats over 12 months. The bag is torn in the photograph, and the source photo includes a HomeJobsByMOM.com watermark. This is not a prescription diet.',
    credit: { source: 'https://www.flickr.com/photos/76588981@N02/13061694903', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'www.homejobsbymom.com' },
  },
  {
    slug: 'parrot-seed-mix', name: 'Parrot seed mix', category: 'food', species: ['african-grey-parrot', 'budgerigar', 'cockatiel', 'conure', 'lovebird'], seller: 'helen-cho', price: 900, file: 'parrot-seed-mix.jpg',
    materials: 'Loose sunflower seeds, peanuts, corn, and peas, as shown.',
    usage: 'This is loose seed, not a sealed retail bag. The source photograph includes a photographer watermark. It is not a canary or finch mix and it is not a complete diet.',
    credit: { source: 'https://www.flickr.com/photos/93087247@N00/66619384', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'SantaRosa OLD SKOOL' },
  },
  {
    slug: 'mealworms', name: 'Mealworms', category: 'treats', species: ['chicken', 'silkie-chicken', 'bearded-dragon', 'leopard-gecko'], seller: 'samir-haddad', price: 1200, file: 'mealworms.jpg',
    materials: 'Live mealworm larvae in a jar, as shown.',
    usage: 'The larvae are shown soaking in a jar. Quantity is not recorded. This is not a dried retail tub and it is not a complete diet.',
    credit: { source: 'https://www.flickr.com/photos/10413717@N08/13957649551', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Smabs Sputzer (1956-2017)' },
  },
  {
    slug: 'rumewite-energy-block', name: 'High-energy livestock block', category: 'food', species: 'livestock', seller: 'nora-lindgren', price: 3800, file: 'rumewite-energy-block.jpg',
    materials: 'Bagged feed block, as shown.',
    usage: 'The sack is labelled Rumewite high energy, one high energy block for cattle and sheep, 22.5 kg. It is photographed in a trailer. Mineral analysis is not recorded.',
    credit: { source: 'http://www.geograph.org.uk/photo/510723', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/', author: 'Rudi Winter' },
  },
  {
    slug: 'seed-bell', name: 'Seed bell', category: 'treats', species: ['budgerigar', 'canary', 'finch'], seller: 'helen-cho', price: 600, file: 'seed-bell.jpg',
    materials: 'Pressed seed cake on a hanger, as shown.',
    usage: 'A finch is eating the bell in the photograph. The bird is not included. This is a seed cake, not a complete diet, and it is not sized for large parrots.',
    credit: { source: 'https://www.flickr.com/photos/21656109@N00/3165222464', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Jessie Pearl' },
  },
  {
    slug: 'dried-mealworms', name: 'Dried mealworms', category: 'treats', species: ['chicken', 'silkie-chicken', 'bearded-dragon', 'leopard-gecko'], seller: 'samir-haddad', price: 1400, file: 'dried-mealworms.jpg',
    materials: 'Dried mealworm larvae, as shown.',
    usage: 'The larvae are shown loose. Quantity and any brand are not recorded. This is not a sealed retail tub and it is not a complete diet.',
    credit: { source: 'https://www.flickr.com/photos/90863480@N00/8713058876', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/', author: 'theilr' },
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
  const haySource = path.join(__dirname, '../../frontend/public/media/supplies/review/more/timothy-hay-0.jpg');
  const hayTarget = path.join(__dirname, '../../frontend/public/media/supplies/catalogue/timothy-hay.jpg');
  if (!fs.existsSync(hayTarget)) fs.copyFileSync(haySource, hayTarget);

  const [org] = await query("SELECT id FROM organizations WHERE slug = 'petlov'");
  const [warehouse] = await query('SELECT id FROM warehouses WHERE organization_id = ? ORDER BY id LIMIT 1', [org.id]);
  const categories = await query('SELECT id, slug FROM product_categories');
  const categoryId = new Map(categories.map((row) => [row.slug, row.id]));
  const species = await query('SELECT id, slug FROM animal_species WHERE commerce_status = "permitted"');
  const speciesId = new Map(species.map((row) => [row.slug, row.id]));
  const sellers = await query('SELECT id, slug FROM demonstration_sellers');
  const sellerId = new Map(sellers.map((row) => [row.slug, row.id]));

  for (const feed of FEEDS) {
    SPECIALIST[feed.slug] = feed.seller;
    const existing = await query('SELECT id FROM products WHERE slug = ?', [feed.slug]);
    if (existing.length) continue;
    const slugs = feed.species === 'hay'
      ? [...await speciesFor('rabbits'), ...await speciesFor('guinea-pigs'), 'chinchilla']
      : feed.species === 'livestock'
        ? [...await speciesFor('cattle'), ...await speciesFor('sheep')]
        : await speciesFor(feed.species);
    if (!slugs.length) throw new Error(`No species for ${feed.slug}`);
    const result = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, materials_text, delivery_note, usage_note)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'published', 'USD', 1, 'none', 1, 0, ?, ?, ?)`,
      [uuid(), feed.slug, org.id, categoryId.get(feed.category), feed.name, `${feed.name}. ${NOTE}`, feed.materials, DELIVERY, feed.usage],
    );
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Standard', ?, 'active')",
      [result.insertId, `PL-${feed.slug}`.toUpperCase(), feed.price],
    );
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 40, 0)', [variant.insertId, warehouse.id]);
    await query(
      'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, 0, ?, ?, ?, ?)',
      [result.insertId, `/media/supplies/catalogue/${feed.file}`, 'image/jpeg', feed.credit.source, feed.credit.license, feed.credit.licenseUrl, feed.credit.author],
    );
    for (const slug of slugs) await query('INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [result.insertId, speciesId.get(slug)]);
    const requirements = await query(
      `SELECT id FROM care_requirements WHERE species_id IN (${slugs.map(() => '?').join(',')}) AND product_category_id = ? AND is_active = 1`,
      [...slugs.map((slug) => speciesId.get(slug)), categoryId.get(feed.category)],
    );
    for (const requirement of requirements) await query('INSERT IGNORE INTO care_requirement_products (requirement_id, product_id) VALUES (?, ?)', [requirement.id, result.insertId]);
  }

  for (const kit of KITS) {
    SPECIALIST[kit.slug] = kit.seller;
    const existing = await query('SELECT id FROM products WHERE slug = ?', [kit.slug]);
    if (existing.length) continue;
    const components = [];
    for (const slug of kit.parts) {
      const [component] = await query(
        `SELECT p.id, p.name, p.category_id, v.id AS variant_id, v.price_minor, m.author_name, m.license_name
         FROM products p
         JOIN product_variants v ON v.product_id = p.id AND v.status = 'active'
         LEFT JOIN product_media m ON m.product_id = p.id AND m.sort_order = 0
         WHERE p.slug = ? LIMIT 1`,
        [slug],
      );
      if (!component) throw new Error(`Missing component ${slug}`);
      components.push(component);
    }
    const slugs = kit.species === 'hay'
      ? [...await speciesFor('rabbits'), ...await speciesFor('guinea-pigs'), 'chinchilla']
      : await speciesFor(kit.species);
    const price = components.reduce((sum, component) => sum + Number(component.price_minor), 0);
    const authors = components.map((component) => component.author_name).filter(Boolean).join('; ');
    const license = components.some((component) => String(component.license_name || '').includes('BY-SA')) ? 'CC BY-SA 4.0' : 'CC BY 2.0';
    const licenseUrl = license.includes('BY-SA') ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/2.0/';
    const result = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, materials_text, package_contents, delivery_note, usage_note)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'published', 'USD', 1, 'none', 1, 1, ?, ?, ?, ?)`,
      [uuid(), kit.slug, org.id, categoryId.get(kit.category), kit.name, `${kit.name}. ${NOTE}`, 'Included items, photographed together.', components.map((component) => component.name).join('; '), DELIVERY, `${kit.usage} ${KIT_NOTE}`],
    );
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Standard', ?, 'active')",
      [result.insertId, `PL-KIT-${kit.slug}`.slice(0, 64).toUpperCase(), price],
    );
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 20, 0)', [variant.insertId, warehouse.id]);
    await query(
      'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, 0, NULL, ?, ?, ?)',
      [result.insertId, `/media/supplies/catalogue/${kit.file}`, 'image/jpeg', license, licenseUrl, `Included items arranged together; ${authors}`],
    );
    let sort = 1;
    for (const component of components) {
      await query(
        'INSERT INTO product_kit_components (kit_variant_id, component_variant_id, quantity) VALUES (?, ?, 1)',
        [variant.insertId, component.variant_id],
      );
      const [photo] = await query('SELECT storage_key, mime_type, source_url, license_name, license_url, author_name FROM product_media WHERE product_id = ? AND sort_order = 0', [component.id]);
      if (photo) {
        await query(
          'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [result.insertId, photo.storage_key, photo.mime_type, sort, photo.source_url, photo.license_name, photo.license_url, photo.author_name],
        );
        sort += 1;
      }
    }
    for (const slug of slugs) {
      if (!speciesId.has(slug)) throw new Error(`Unknown species ${slug}`);
      await query('INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [result.insertId, speciesId.get(slug)]);
    }
    const categoryIds = [...new Set([categoryId.get(kit.category), ...components.map((component) => component.category_id)])];
    const requirements = await query(
      `SELECT id FROM care_requirements WHERE species_id IN (${slugs.map(() => '?').join(',')}) AND product_category_id IN (${categoryIds.map(() => '?').join(',')}) AND is_active = 1`,
      [...slugs.map((slug) => speciesId.get(slug)), ...categoryIds],
    );
    for (const requirement of requirements) await query('INSERT IGNORE INTO care_requirement_products (requirement_id, product_id) VALUES (?, ?)', [requirement.id, result.insertId]);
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
  const counts = await query("SELECT COUNT(*) n, SUM(is_kit) kits FROM products WHERE status='published' AND is_sample=1");
  console.log(JSON.stringify({ published: published.length, kits: counts[0].kits, petlov: petlovCount, independent: published.length - petlovCount }, null, 2));
  await pool.end();
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
