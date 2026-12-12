const fs = require('fs');
const path = require('path');
const { query, pool } = require('../src/config/db');
const { uuid } = require('../src/utils/cryptoBox');

const photoDir = path.join(__dirname, '../../frontend/public/media/supplies/catalogue');
const NOTE = 'Demonstration asking price. A current retail quotation was not recorded for this listing. Dimensions that are not visible in the source photograph are not stated.';
const DELIVERY = 'Demonstration stock. Sandbox checkout only. This is not a live carrier quote.';
const KIT_NOTE = 'The photograph shows the included items together. It is not manufacturer packaging. A kit does not meet every welfare need of a particular animal.';

const DOGS = ['beagle', 'border-collie', 'boxer', 'dachshund', 'dog', 'french-bulldog', 'golden-retriever', 'shih-tzu'];
const CATS = ['bengal-cat', 'british-shorthair', 'cat', 'maine-coon', 'persian-cat', 'ragdoll-cat', 'siamese-cat'];
const RABBITS = ['holland-lop-rabbit', 'lionhead-rabbit', 'netherland-dwarf-rabbit', 'rabbit', 'rex-rabbit'];
const GUINEA = ['abyssinian-guinea-pig', 'american-guinea-pig', 'guinea-pig', 'peruvian-guinea-pig', 'teddy-guinea-pig'];
const HAMSTERS = ['chinese-hamster', 'dwarf-hamster', 'roborovski-hamster', 'syrian-hamster'];
const FERRETS = ['albino-ferret', 'black-footed-ferret', 'ferret', 'sable-ferret'];
const SMALL = ['chinchilla', 'degu', 'fancy-mouse', 'fancy-rat', 'gerbil', 'hedgehog', 'sugar-glider'];
const WHEEL = ['chinese-hamster', 'dwarf-hamster', 'roborovski-hamster', 'syrian-hamster', 'fancy-mouse', 'fancy-rat', 'gerbil', 'degu'];
const CHICKENS = ['chicken', 'silkie-chicken'];
const CATTLE = ['angus-cattle', 'cattle', 'hereford-cattle', 'holstein-cattle', 'jersey-cattle'];
const BALE = ['angus-cattle', 'cattle', 'hereford-cattle', 'holstein-cattle', 'jersey-cattle', 'appaloosa', 'arabian-horse', 'friesian-horse', 'horse', 'quarter-horse', 'connemara-pony', 'dartmoor-pony', 'pony', 'shetland-pony', 'dorper-sheep', 'jacob-sheep', 'merino-sheep', 'sheep', 'suffolk-sheep', 'boer-goat', 'goat', 'nigerian-dwarf-goat', 'pygmy-goat', 'saanen-goat', 'alpaca', 'llama', 'donkey', 'camel'];
const BOWL = [...DOGS, ...CATS, ...RABBITS, ...GUINEA, ...FERRETS, ...SMALL];
const BOTTLE = [...HAMSTERS, ...GUINEA, ...RABBITS, ...FERRETS, ...SMALL];

const PRODUCTS = [
  { slug: 'stainless-steel-feeding-bowl', name: 'Stainless steel feeding bowl', category: 'feeding', species: BOWL, seller: 'north-end-pet-supply', price: 1400, file: 'stainless-steel-feeding-bowl.jpg', materials: 'Stainless steel, as shown.', usage: 'One bowl for food or water. Diameter and capacity are not recorded, so confirm it suits the animal. The same bowl is listed once for the species that can use it.', age: 'Not an aquarium or a poultry drinker.' },
  { slug: 'printed-plastic-cat-bowls', name: 'Printed plastic cat bowls', category: 'feeding', species: CATS, seller: 'lena-moreau', price: 900, file: 'printed-plastic-cat-bowls.jpg', package: 'Two shallow plastic bowls, yellow and blue, as shown.', usage: 'Wash them before use. The cat drawing is printed on the bowls. This is not a weighted or tip-proof bowl.', age: 'For cats. Not a deep water crock for a large dog.' },
  { slug: 'wooden-guinea-pig-hutch', name: 'Wooden guinea pig hutch', category: 'enclosures', species: GUINEA, seller: 'jonah-hale', price: 18000, file: 'wooden-guinea-pig-hutch.jpg', materials: 'Timber hutch with wire-mesh windows and a run, as shown.', usage: 'The photograph is taken in a garden. Floor area, shelter from rain, and winter cover are not measured. A hutch is not a complete living space by itself.', age: 'Internal dimensions are not recorded. Confirm the guinea pig can stretch out.' },
  { slug: 'sipper-water-bottle', name: 'Sipper water bottle', category: 'feeding', species: BOTTLE, seller: 'jonah-hale', price: 800, file: 'sipper-water-bottle.jpg', materials: 'Plastic bottle with a metal sipper tube, as shown.', usage: 'Fill it completely and check the ball bearing moves. The cartoons are printed on this bottle. Capacity is not recorded.', age: 'Suitable where the animal can reach a sipper. Not a poultry drinker or an open livestock trough.' },
  { slug: 'fleece-ferret-hammock', name: 'Fleece ferret hammock', category: 'bedding', species: FERRETS, seller: 'ruth-okonkwo', price: 1600, file: 'fleece-ferret-hammock.jpg', materials: 'Fleece sling with hanging straps, as shown.', usage: 'The photograph shows ferrets resting in the hammock inside a wire cage. The cage in the background is not included and its dimensions are not recorded.', age: 'For ferrets that are already using a secure enclosure. Check the straps cannot form a loop around a neck.' },
  { slug: 'chinchilla-dust-bath', name: 'Chinchilla dust bath', category: 'hygiene', species: ['chinchilla'], seller: 'ruth-okonkwo', price: 2200, file: 'chinchilla-dust-bath.jpg', package: 'A plastic bath tub filled with dust, as shown. The dust weight is not recorded.', usage: 'A chinchilla is in the bath in the photograph. Offer the bath, then remove it so the dust is not left in the enclosure all day. This is not a water bath.', age: 'For chinchillas. Do not use water or ordinary sand unless a chinchilla dust is supplied.' },
  { slug: 'wooden-pigeon-loft', name: 'Wooden pigeon loft', category: 'enclosures', species: ['domestic-pigeon', 'domestic-pigeon-other'], seller: 'helen-cho', price: 35000, file: 'wooden-pigeon-loft.jpg', materials: 'Timber loft with a shingle roof and landing boards, as shown.', usage: 'Pigeons are standing on the roof in the photograph. The sign on that loft reads White Racing Pigeon Loft. Perch count, nest boxes, and floor area are not recorded.', age: 'For domestic pigeons. Not a budgerigar or finch cage.' },
  { slug: 'solid-wooden-running-wheel', name: 'Solid wooden running wheel', category: 'toys', species: WHEEL, seller: 'jonah-hale', price: 3200, file: 'solid-wooden-running-wheel.jpg', materials: 'Solid wooden wheel, as shown.', package: 'One wheel. The source file title records a 33 cm diameter.', usage: 'The running surface is solid. A separate toy in the photograph carries a Carno label; that toy is not part of this listing.', age: '33 cm is recorded in the source title. Suitable for the hamsters, mice, gerbils, rats, and degus listed. Not for chinchillas, hedgehogs, or sugar gliders.' },
  { slug: 'backyard-chicken-coop', name: 'Backyard chicken coop', category: 'farm', species: CHICKENS, seller: 'nora-lindgren', price: 42000, file: 'backyard-chicken-coop.jpg', materials: 'Timber house with a metal roof and an attached wire run, as shown.', usage: 'Nest-box count, pop-hole size, and fox-proofing are not recorded. Site it on ground that drains. This coop is sized for chickens, not geese, turkeys, or quail.', age: 'For chickens and silkies. Confirm the bird can stand in the house and the run.' },
  { slug: 'wooden-poultry-nest-boxes', name: 'Wooden poultry nest boxes', category: 'farm', species: CHICKENS, seller: 'nora-lindgren', price: 7500, file: 'wooden-poultry-nest-boxes.jpg', materials: 'Timber nest-box bank under a mesh brooder, as shown.', package: 'The nest-box row is the listed item. Bedding in the photograph is not a measured quantity.', usage: 'Chickens are standing beside the boxes. Box count is visible but not stated as a specification. Not sized for geese, turkeys, or quail.', age: 'For laying chickens and silkies.' },
  { slug: 'covered-cattle-feeder', name: 'Covered cattle feeder', category: 'farm', species: CATTLE, seller: 'nora-lindgren', price: 68000, file: 'covered-cattle-feeder.jpg', materials: 'Steel feeder with a corrugated roof and a trough, as shown.', usage: 'The French source title describes it as a feeder for cows. Capacity and the feed it holds are not recorded. The rail spacing is for cattle.', age: 'For cattle. Not a sheep creep feeder or a poultry trough.' },
  { slug: 'round-bale-feeder-ring', name: 'Round bale feeder ring', category: 'farm', species: BALE, seller: 'nora-lindgren', price: 18000, file: 'round-bale-feeder-ring.jpg', materials: 'Metal ring feeder with a roof over a round bale, as shown.', usage: 'The photograph is taken from a distance. Bale size and animal capacity are not recorded. It holds forage; it is not a complete diet.', age: 'For cattle, horses, ponies, sheep, goats, and the camelids listed. Not poultry or pet housing.' },
  { slug: 'bolster-dog-bed', name: 'Bolster dog bed', category: 'bedding', species: DOGS, seller: 'mara-ellison', price: 4500, file: 'bolster-dog-bed.jpg', materials: 'Fabric bolster bed, as shown.', usage: 'A dog is resting on the bed in the photograph. Length, fill, and wash method are not recorded. A small label is visible on the bed; the brand is not stated here.', age: 'Choose a bed the dog can lie on stretched out. Size is not recorded.' },
];

const KITS = [
  { slug: 'guinea-pig-arrival-kit', name: 'Guinea pig arrival kit', category: 'enclosures', species: GUINEA, seller: 'jonah-hale', file: 'guinea-pig-arrival-kit.jpg', parts: ['wooden-guinea-pig-hutch', 'sipper-water-bottle', 'stainless-steel-feeding-bowl'], usage: 'Includes the hutch, sipper bottle, and steel bowl. Hay, vitamin C, a companion, and veterinary care are not included.' },
  { slug: 'ferret-comfort-kit', name: 'Ferret comfort kit', category: 'bedding', species: FERRETS, seller: 'ruth-okonkwo', file: 'ferret-comfort-kit.jpg', parts: ['fleece-ferret-hammock', 'sipper-water-bottle', 'stainless-steel-feeding-bowl'], usage: 'Includes the hammock, sipper bottle, and steel bowl. It does not include a secure enclosure, food, or litter.' },
  { slug: 'hamster-habitat-kit', name: 'Hamster habitat kit', category: 'enclosures', species: HAMSTERS, seller: 'jonah-hale', file: 'hamster-habitat-kit.jpg', parts: ['glass-rodent-enclosure', 'solid-wooden-running-wheel', 'sipper-water-bottle'], usage: 'Includes the glass enclosure, the 33 cm solid wheel, and a sipper bottle. Bedding, food, and a hide are not included. The wheel is larger than some dwarf hamsters need and is still a solid surface.' },
  { slug: 'chicken-housing-kit', name: 'Chicken housing kit', category: 'farm', species: CHICKENS, seller: 'nora-lindgren', file: 'chicken-housing-kit.jpg', parts: ['backyard-chicken-coop', 'wooden-poultry-nest-boxes'], usage: 'Includes the coop with run and the nest-box bank. A feeder, drinker, and feed are not included. Not for geese, turkeys, or quail.' },
  { slug: 'dog-rest-and-bowl-kit', name: 'Dog rest and bowl kit', category: 'bedding', species: DOGS, seller: 'mara-ellison', file: 'dog-rest-and-bowl-kit.jpg', parts: ['bolster-dog-bed', 'stainless-steel-feeding-bowl'], usage: 'Includes the bolster bed and the steel bowl. Food, a lead, and identification are not included.' },
  { slug: 'cattle-yard-kit', name: 'Cattle yard kit', category: 'farm', species: CATTLE, seller: 'nora-lindgren', file: 'cattle-yard-kit.jpg', parts: ['covered-cattle-feeder', 'concrete-livestock-water-trough'], usage: 'Includes the covered feeder and the concrete water trough. Feed, forage analysis, and handling facilities are not included.' },
];

const EXISTING_SELLER = {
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
};

const CREDITS = {
  'stainless-steel-feeding-bowl.jpg': { source: 'https://www.flickr.com/photos/9512074@N02/1255038909', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'G & A Sattler' },
  'printed-plastic-cat-bowls.jpg': { source: 'https://www.flickr.com/photos/67113020@N00/5881705510', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Jay Shouldol' },
  'wooden-guinea-pig-hutch.jpg': { source: 'https://www.flickr.com/photos/25652278@N03/3697732307', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'David Masters' },
  'sipper-water-bottle.jpg': { source: 'https://commons.wikimedia.org/wiki/File:The_drinker_for.JPG', license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0', author: 'Pogrebnoj-Alexandroff' },
  'fleece-ferret-hammock.jpg': { source: 'https://www.flickr.com/photos/9426349@N07/8086773939', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Max Moreau' },
  'chinchilla-dust-bath.jpg': { source: 'https://www.flickr.com/photos/15923063@N00/27445980174', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'CarbonNYC' },
  'wooden-pigeon-loft.jpg': { source: 'https://www.flickr.com/photos/84108876@N00/2911696836', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'Jason Pratt' },
  'solid-wooden-running-wheel.jpg': { source: 'https://commons.wikimedia.org/wiki/File:Wooden_33cm_Hamster_Wheel.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', author: 'Mintyfrills' },
  'backyard-chicken-coop.jpg': { source: 'https://commons.wikimedia.org/wiki/File:Chicken_Coop_finally_finished.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', author: 'Allan Hack' },
  'wooden-poultry-nest-boxes.jpg': { source: 'https://www.flickr.com/photos/29278394@N00/8103318366', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', author: 'normanack' },
  'covered-cattle-feeder.jpg': { source: 'https://commons.wikimedia.org/wiki/File:Mangeoire_pour_vaches_@_Osmery_FR18.jpg', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', author: 'Ulmeracien' },
  'round-bale-feeder-ring.jpg': { source: 'https://commons.wikimedia.org/wiki/File:Hay_rack_-_geograph.org.uk_-_688285.jpg', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', author: 'John Poyser' },
  'bolster-dog-bed.jpg': { source: 'https://commons.wikimedia.org/wiki/File:Washable_Dog_Beds_(248152059).jpg', license: 'CC0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', author: 'Tony Kakkar' },
};

function plain(value) {
  return String(value || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim().slice(0, 240);
}

async function removeSlugs(slugs) {
  if (!slugs.length) return;
  const existing = await query(`SELECT id FROM products WHERE slug IN (${slugs.map(() => '?').join(',')})`, slugs);
  if (!existing.length) return;
  const ids = existing.map((row) => row.id);
  const marks = ids.map(() => '?').join(',');
  const variants = await query(`SELECT id FROM product_variants WHERE product_id IN (${marks})`, ids);
  if (variants.length) {
    const variantIds = variants.map((row) => row.id);
    const variantMarks = variantIds.map(() => '?').join(',');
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

async function linkSpecies(productId, slugs, speciesId, categoryId) {
  const ids = slugs.map((slug) => {
    const id = speciesId.get(slug);
    if (!id) throw new Error(`Unknown species ${slug}`);
    return id;
  });
  for (const id of ids) {
    await query('INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)', [productId, id]);
  }
  const requirements = await query(
    `SELECT id FROM care_requirements WHERE species_id IN (${ids.map(() => '?').join(',')}) AND product_category_id = ? AND is_active = 1`,
    [...ids, categoryId],
  );
  for (const requirement of requirements) {
    await query('INSERT IGNORE INTO care_requirement_products (requirement_id, product_id) VALUES (?, ?)', [requirement.id, productId]);
  }
}

async function main() {
  for (const product of PRODUCTS) {
    if (!fs.existsSync(path.join(photoDir, product.file))) throw new Error(`Missing photograph ${product.file}`);
    if (!CREDITS[product.file]) throw new Error(`Missing credit ${product.file}`);
  }
  for (const kit of KITS) {
    if (!fs.existsSync(path.join(photoDir, kit.file))) throw new Error(`Missing photograph ${kit.file}`);
  }
  const backup = path.join(__dirname, '../../backups', `petlov-before-supply-expansion-${new Date().toISOString().slice(0, 10)}.json`);
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  fs.writeFileSync(backup, JSON.stringify({
    products: await query('SELECT id, slug, status FROM products'),
    listings: await query('SELECT id, public_id, status FROM animal_listings'),
  }));

  const [org] = await query("SELECT id FROM organizations WHERE slug = 'petlov'");
  const [warehouse] = await query('SELECT id FROM warehouses WHERE organization_id = ? ORDER BY id LIMIT 1', [org.id]);
  const categories = await query('SELECT id, slug FROM product_categories');
  const categoryId = new Map(categories.map((row) => [row.slug, row.id]));
  const speciesRows = await query("SELECT id, slug FROM animal_species WHERE commerce_status = 'permitted'");
  const speciesId = new Map(speciesRows.map((row) => [row.slug, row.id]));
  const sellers = await query('SELECT id, slug FROM demonstration_sellers');
  const sellerId = new Map(sellers.map((row) => [row.slug, row.id]));

  await removeSlugs([...PRODUCTS, ...KITS].map((item) => item.slug));

  for (const product of PRODUCTS) {
    const credit = CREDITS[product.file];
    const result = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, demonstration_seller_id, materials_text, package_contents, age_size_note, delivery_note, usage_note)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'published', 'USD', 1, 'none', 1, 0, ?, ?, ?, ?, ?, ?)`,
      [uuid(), product.slug, org.id, categoryId.get(product.category), product.name, `${product.name}. ${NOTE}`, sellerId.get(product.seller), product.materials || null, product.package || null, product.age || null, DELIVERY, product.usage],
    );
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Standard', ?, 'active')",
      [result.insertId, `PL-${product.slug}`.slice(0, 64).toUpperCase(), product.price],
    );
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 40, 0)', [variant.insertId, warehouse.id]);
    await query(
      'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, 0, ?, ?, ?, ?)',
      [result.insertId, `/media/supplies/catalogue/${product.file}`, 'image/jpeg', credit.source, credit.license, credit.licenseUrl, plain(credit.author)],
    );
    await linkSpecies(result.insertId, product.species, speciesId, categoryId.get(product.category));
  }

  for (const kit of KITS) {
    const parts = await query(
      `SELECT v.id, v.price_minor, p.name, p.slug FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.slug IN (${kit.parts.map(() => '?').join(',')})`,
      kit.parts,
    );
    if (parts.length !== kit.parts.length) throw new Error(`Kit ${kit.slug} is missing a component`);
    const price = parts.reduce((sum, part) => sum + Number(part.price_minor), 0);
    const result = await query(
      `INSERT INTO products (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class, is_sample, is_kit, demonstration_seller_id, package_contents, delivery_note, usage_note)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'published', 'USD', 1, 'none', 1, 1, ?, ?, ?, ?)`,
      [uuid(), kit.slug, org.id, categoryId.get(kit.category), kit.name, `${kit.name}. The price is the sum of the included products. ${NOTE}`, sellerId.get(kit.seller), parts.map((part) => part.name).join('; '), DELIVERY, `${kit.usage} ${KIT_NOTE}`],
    );
    const variant = await query(
      "INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, 'Kit', ?, 'active')",
      [result.insertId, `PL-KIT-${kit.slug}`.slice(0, 64).toUpperCase(), price],
    );
    await query('INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, 20, 0)', [variant.insertId, warehouse.id]);
    const componentCredits = kit.parts.map((slug) => {
      const product = PRODUCTS.find((item) => item.slug === slug);
      return product ? CREDITS[product.file] : null;
    }).filter(Boolean);
    const authors = ['Included items arranged together', ...componentCredits.map((credit) => credit.author)].join('; ');
    await query(
      'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, 0, ?, ?, ?, ?)',
      [result.insertId, `/media/supplies/catalogue/${kit.file}`, 'image/jpeg', componentCredits[0]?.source || null, 'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0', plain(authors)],
    );
    for (const [index, slug] of kit.parts.entries()) {
      const product = PRODUCTS.find((item) => item.slug === slug);
      const file = product ? product.file : {
        'glass-rodent-enclosure': 'finished-hamster-habitat-project.jpg',
        'concrete-livestock-water-trough': 'livestock-water-trough-geograph-org-uk-7440775.jpg',
      }[slug];
      const credit = product ? CREDITS[product.file] : null;
      if (file) {
        await query(
          'INSERT INTO product_media (product_id, storage_key, mime_type, sort_order, source_url, license_name, license_url, author_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [result.insertId, `/media/supplies/catalogue/${file}`, 'image/jpeg', index + 1, credit?.source || null, credit?.license || null, credit?.licenseUrl || null, plain(credit?.author || 'Component photograph')],
        );
      }
    }
    for (const part of parts) {
      await query('INSERT INTO product_kit_components (kit_variant_id, component_variant_id, quantity) VALUES (?, ?, 1)', [variant.insertId, part.id]);
    }
    await linkSpecies(result.insertId, kit.species, speciesId, categoryId.get(kit.category));
  }

  const specialist = { ...EXISTING_SELLER };
  for (const item of [...PRODUCTS, ...KITS]) specialist[item.slug] = item.seller;
  const published = await query("SELECT id, slug FROM products WHERE status = 'published' AND is_sample = 1 ORDER BY slug");
  const petlovCount = Math.round(published.length * 0.4);
  const holding = new Map();
  for (const product of published) {
    const owner = specialist[product.slug];
    if (!owner) throw new Error(`No specialist for ${product.slug}`);
    holding.set(owner, (holding.get(owner) || 0) + 1);
  }
  const petlovProducts = new Set();
  for (const product of published) {
    if (petlovProducts.size >= petlovCount) break;
    const owner = specialist[product.slug];
    if (holding.get(owner) <= 1) continue;
    holding.set(owner, holding.get(owner) - 1);
    petlovProducts.add(product.slug);
  }
  if (petlovProducts.size !== petlovCount) throw new Error(`Petlov share is ${petlovProducts.size}, expected ${petlovCount}`);
  for (const product of published) {
    const slug = petlovProducts.has(product.slug) ? 'petlov' : specialist[product.slug];
    await query('UPDATE products SET demonstration_seller_id = ? WHERE id = ?', [sellerId.get(slug), product.id]);
  }

  const split = await query(
    `SELECT d.slug, d.is_platform, COUNT(*) n
     FROM products p JOIN demonstration_sellers d ON d.id = p.demonstration_seller_id
     WHERE p.status = 'published' GROUP BY d.slug, d.is_platform ORDER BY d.is_platform DESC, d.slug`,
  );
  const covered = await query(
    `SELECT c.slug category, COUNT(DISTINCT s.id) covered
     FROM animal_species s
     JOIN animal_categories c ON c.id = s.category_id
     WHERE s.commerce_status = 'permitted'
       AND EXISTS (SELECT 1 FROM product_species_compatibility pc JOIN products p ON p.id = pc.product_id AND p.status = 'published' WHERE pc.species_id = s.id)
     GROUP BY c.slug`,
  );
  const missing = await query(
    `SELECT s.slug FROM animal_species s
     WHERE s.commerce_status = 'permitted'
       AND NOT EXISTS (SELECT 1 FROM product_species_compatibility pc JOIN products p ON p.id = pc.product_id AND p.status = 'published' WHERE pc.species_id = s.id)
     ORDER BY s.slug`,
  );
  const totals = await query("SELECT COUNT(*) products, SUM(is_kit = 1) kits FROM products WHERE status = 'published'");
  const photos = await query("SELECT COUNT(DISTINCT m.storage_key) photos FROM product_media m JOIN products p ON p.id = m.product_id WHERE p.status = 'published'");
  console.log(JSON.stringify({
    backup,
    published: Number(totals[0].products),
    kits: Number(totals[0].kits),
    uniquePhotos: Number(photos[0].photos),
    petlovShare: petlovCount,
    catalogueSize: published.length,
    sellers: split.map((row) => ({ slug: row.slug, platform: Number(row.is_platform), n: Number(row.n) })),
    covered,
    stillWithoutAProduct: missing.map((row) => row.slug),
  }, null, 2));
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
