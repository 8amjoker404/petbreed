const bcrypt = require('bcryptjs');
const { query } = require('../src/config/db');
const { uuid } = require('../src/utils/cryptoBox');
const { env } = require('../src/config/env');

const CURRENCIES = [
  ['USD', 'US dollar', 2, '$'],
  ['EUR', 'Euro', 2, '€'],
  ['GBP', 'Pound sterling', 2, '£'],
  ['CAD', 'Canadian dollar', 2, 'CA$'],
  ['AUD', 'Australian dollar', 2, 'A$'],
  ['JPY', 'Yen', 0, '¥'],
  ['NGN', 'Naira', 2, '₦'],
  ['ZAR', 'Rand', 2, 'R'],
  ['BRL', 'Real', 2, 'R$'],
  ['MXN', 'Mexican peso', 2, 'MX$'],
  ['SEK', 'Swedish krona', 2, 'kr'],
  ['NOK', 'Norwegian krone', 2, 'kr'],
  ['DKK', 'Danish krone', 2, 'kr'],
  ['SGD', 'Singapore dollar', 2, 'S$'],
  ['AED', 'UAE dirham', 2, 'AED'],
  ['KES', 'Kenyan shilling', 2, 'KSh'],
  ['NZD', 'New Zealand dollar', 2, 'NZ$'],
];

const COUNTRIES = [
  ['US', 'United States', 'USD'],
  ['CA', 'Canada', 'CAD'],
  ['GB', 'United Kingdom', 'GBP'],
  ['IE', 'Ireland', 'EUR'],
  ['DE', 'Germany', 'EUR'],
  ['FR', 'France', 'EUR'],
  ['NL', 'Netherlands', 'EUR'],
  ['SE', 'Sweden', 'SEK'],
  ['NO', 'Norway', 'NOK'],
  ['DK', 'Denmark', 'DKK'],
  ['AU', 'Australia', 'AUD'],
  ['NZ', 'New Zealand', 'NZD'],
  ['JP', 'Japan', 'JPY'],
  ['SG', 'Singapore', 'SGD'],
  ['AE', 'United Arab Emirates', 'AED'],
  ['NG', 'Nigeria', 'NGN'],
  ['ZA', 'South Africa', 'ZAR'],
  ['KE', 'Kenya', 'KES'],
  ['BR', 'Brazil', 'BRL'],
  ['MX', 'Mexico', 'MXN'],
];

const PERMISSIONS = [
  ['account.read', 'Read the signed-in account'],
  ['account.write', 'Update the signed-in account'],
  ['commerce.checkout', 'Place orders'],
  ['commerce.order.fulfill', 'Fulfill seller orders'],
  ['catalog.listing.create', 'Create animal listings'],
  ['catalog.listing.moderate', 'Moderate animal listings'],
  ['catalog.product.create', 'Create products'],
  ['catalog.taxonomy.manage', 'Manage species and breeds'],
  ['care.rules.manage', 'Manage care requirements'],
  ['animals.read', 'Read animal profiles the account owns'],
  ['animals.write', 'Update animal profiles the account owns'],
  ['messaging.use', 'Use messages'],
  ['bookings.manage', 'Manage service bookings'],
  ['admin.access', 'Open administration'],
  ['admin.users', 'Review accounts and businesses'],
  ['admin.suspend', 'Suspend accounts'],
  ['admin.settings', 'Change platform settings'],
  ['admin.support', 'Handle support cases'],
  ['finance.read', 'Read the ledger'],
  ['finance.reconcile', 'Reconcile payments'],
  ['finance.refund', 'Record refunds'],
  ['moderation.manage', 'Manage reports'],
];

const ROLES = [
  ['customer', 'Customer', 'Buys and cares for animals', 0, ['account.read', 'account.write', 'commerce.checkout', 'animals.read', 'animals.write', 'messaging.use']],
  ['seller', 'Animal seller', 'Lists animals after verification', 0, ['catalog.listing.create', 'commerce.order.fulfill', 'messaging.use']],
  ['breeder', 'Breeder', 'Lists animals from a breeding business', 0, ['catalog.listing.create', 'commerce.order.fulfill', 'messaging.use']],
  ['merchant', 'Product merchant', 'Sells supplies', 0, ['catalog.product.create', 'commerce.order.fulfill']],
  ['veterinarian', 'Veterinarian', 'Offers veterinary services', 0, ['bookings.manage', 'messaging.use']],
  ['groomer', 'Groomer', 'Offers grooming', 0, ['bookings.manage', 'messaging.use']],
  ['trainer', 'Trainer', 'Offers training', 0, ['bookings.manage', 'messaging.use']],
  ['boarding_provider', 'Boarding provider', 'Offers boarding and daycare', 0, ['bookings.manage']],
  ['transporter', 'Transporter', 'Offers animal transportation', 0, ['bookings.manage']],
  ['shelter', 'Shelter', 'Places animals for adoption', 0, ['catalog.listing.create', 'messaging.use']],
  ['support_agent', 'Support agent', 'Helps customers', 0, ['admin.support', 'messaging.use', 'moderation.manage']],
  ['finance_admin', 'Finance administrator', 'Reviews money movement', 0, ['admin.access', 'finance.read', 'finance.reconcile', 'finance.refund']],
  ['compliance_admin', 'Compliance administrator', 'Reviews welfare and sellers', 0, ['admin.access', 'admin.users', 'catalog.listing.moderate', 'catalog.taxonomy.manage', 'care.rules.manage', 'moderation.manage']],
  ['super_admin', 'Super administrator', 'Full platform administration', 1, ['admin.access', 'admin.users', 'admin.suspend', 'admin.settings', 'admin.support', 'finance.read', 'finance.reconcile', 'finance.refund', 'catalog.listing.moderate', 'care.rules.manage']],
];

const CATEGORIES = [
  ['dogs', 'Dogs', 'Domestic dogs'],
  ['cats', 'Cats', 'Domestic cats'],
  ['birds', 'Birds', 'Companion birds'],
  ['rabbits', 'Rabbits', 'Domestic rabbits'],
  ['hamsters', 'Hamsters', 'Domestic hamsters'],
  ['guinea-pigs', 'Guinea pigs', 'Domestic guinea pigs'],
  ['ferrets', 'Ferrets', 'Domestic ferrets'],
  ['small-mammals', 'Other permitted small mammals', 'Small mammals kept as companions where permitted'],
  ['freshwater-fish', 'Freshwater fish', 'Fish for freshwater aquariums'],
  ['marine-fish', 'Marine fish', 'Fish for marine aquariums'],
  ['reptiles', 'Permitted reptiles', 'Reptiles that may be kept where the law allows'],
  ['horses', 'Horses', 'Domestic horses'],
  ['ponies', 'Ponies', 'Domestic ponies'],
  ['goats', 'Goats', 'Domestic goats'],
  ['sheep', 'Sheep', 'Domestic sheep'],
  ['cattle', 'Cattle', 'Domestic cattle'],
  ['poultry', 'Domestic poultry', 'Chickens, ducks, and other domestic poultry'],
  ['other-domestic', 'Other legally permitted domesticated animals', 'Other domesticated animals an administrator has approved'],
];

const SPECIES = [
  ['dogs', 'dog', 'Dog', 'Canis lupus familiaris', 'permitted', 56, 'recommended', 'Dogs need daily exercise, company, and a secure place to sleep.', 'A secure home and a fenced area or reliable lead.'],
  ['cats', 'cat', 'Cat', 'Felis catus', 'permitted', 84, 'recommended', 'Cats need scratching, hiding places, and consistent feeding.', 'Indoor space with litter, water, and a resting place.'],
  ['birds', 'budgerigar', 'Budgerigar', 'Melopsittacus undulatus', 'permitted', 42, 'optional', 'Budgerigars need flight, company of their own kind where suitable, and a varied diet.', 'A cage or aviary large enough for flight, placed out of draughts and fumes.'],
  ['birds', 'cockatiel', 'Cockatiel', 'Nymphicus hollandicus', 'permitted', 56, 'optional', 'Cockatiels need space, foraging, and a predictable light cycle.', 'An enclosure wide enough for flight and safe perches.'],
  ['rabbits', 'rabbit', 'Rabbit', 'Oryctolagus cuniculus', 'permitted', 56, 'optional', 'Rabbits need hay, room to run, and a companion of their own kind in most cases.', 'A predator-proof enclosure with a sheltered sleeping area.'],
  ['hamsters', 'syrian-hamster', 'Syrian hamster', 'Mesocricetus auratus', 'permitted', 28, 'optional', 'Syrian hamsters are solitary and nocturnal. They need deep bedding and a wheel.', 'A secure enclosure with deep bedding. Do not house two adults together.'],
  ['guinea-pigs', 'guinea-pig', 'Guinea pig', 'Cavia porcellus', 'permitted', 28, 'optional', 'Guinea pigs need hay, vitamin C, and the company of other guinea pigs.', 'A large hutch or indoor pen with shelter.'],
  ['ferrets', 'ferret', 'Ferret', 'Mustela putorius furo', 'permitted', 84, 'optional', 'Ferrets need secure housing, vaccination where recommended, and daily time out of the enclosure.', 'A secure cage and a room that has been checked for escape gaps.'],
  ['small-mammals', 'fancy-rat', 'Fancy rat', 'Rattus norvegicus domestica', 'permitted', 42, 'optional', 'Rats need companions of their own kind, climbing, and a clean enclosure.', 'A well-ventilated cage with solid platforms.'],
  ['freshwater-fish', 'freshwater-community-fish', 'Freshwater community fish', null, 'permitted', 0, 'optional', 'These fish need a cycled aquarium matched to their adult size and temperature.', 'A cycled aquarium. Do not add fish to an uncycled tank.'],
  ['marine-fish', 'clownfish', 'Clownfish', 'Amphiprion ocellaris', 'permitted', 0, 'optional', 'Clownfish need stable marine water and an established aquarium.', 'A marine aquarium that has completed its cycle.'],
  ['reptiles', 'bearded-dragon', 'Bearded dragon', 'Pogona vitticeps', 'permitted', 42, 'optional', 'Bearded dragons need heat, ultraviolet light, and a diet that changes with age.', 'A vivarium with a measured temperature gradient and UVB lighting.'],
  ['horses', 'horse', 'Horse', 'Equus ferus caballus', 'permitted', 180, 'recommended', 'Horses need forage, turnout or exercise, hoof care, and dental care.', 'Safe stabling or pasture and secure fencing.'],
  ['ponies', 'pony', 'Pony', 'Equus ferus caballus', 'permitted', 180, 'recommended', 'Ponies need the same welfare standards as horses, with feeding matched to an easy-keeper metabolism.', 'Safe pasture or stabling.'],
  ['goats', 'goat', 'Goat', 'Capra hircus', 'permitted', 56, 'optional', 'Goats need companionship, browsing, and secure fencing.', 'Fencing designed for goats and shelter from weather.'],
  ['sheep', 'sheep', 'Sheep', 'Ovis aries', 'permitted', 56, 'optional', 'Sheep need a flock, pasture or forage, and hoof and parasite care.', 'Secure pasture and shelter.'],
  ['cattle', 'cattle', 'Cattle', 'Bos taurus', 'permitted', 28, 'optional', 'Cattle need appropriate housing or pasture, handling facilities, and a feeding plan.', 'Pasture or housing and safe handling.'],
  ['poultry', 'chicken', 'Chicken', 'Gallus gallus domesticus', 'permitted', 56, 'optional', 'Chickens need space, a predator-proof house, and a balanced feed.', 'A secure coop and run.'],
  ['other-domestic', 'duck', 'Domestic duck', 'Anas platyrhynchos domesticus', 'permitted', 56, 'optional', 'Ducks need water to wash, a secure house, and a diet made for waterfowl.', 'A predator-proof house and access to water for bathing.'],
  ['other-domestic', 'primate', 'Primate', null, 'prohibited', 0, 'optional', 'Primates are not available on Loving Hearts Pet.', 'Not applicable.'],
  ['other-domestic', 'big-cat', 'Big cat', null, 'prohibited', 0, 'optional', 'Big cats are not available on Loving Hearts Pet.', 'Not applicable.'],
  ['reptiles', 'venomous-snake', 'Venomous snake', null, 'prohibited', 0, 'optional', 'Venomous snakes are not available on Loving Hearts Pet.', 'Not applicable.'],
];

const BREEDS = {
  dog: [['labrador-retriever', 'Labrador retriever', 'large'], ['german-shepherd', 'German shepherd', 'large'], ['poodle', 'Poodle', 'varies'], ['mixed-breed-dog', 'Mixed breed', 'varies']],
  cat: [['domestic-shorthair', 'Domestic shorthair', 'medium'], ['domestic-longhair', 'Domestic longhair', 'medium'], ['mixed-breed-cat', 'Mixed breed', 'varies']],
  budgerigar: [['wild-type', 'Wild type', 'small'], ['english-budgerigar', 'English budgerigar', 'small']],
  rabbit: [['mixed-breed-rabbit', 'Mixed breed', 'medium'], ['lop', 'Lop', 'medium']],
  horse: [['warmblood', 'Warmblood', 'large'], ['thoroughbred', 'Thoroughbred', 'large']],
  pony: [['welsh-pony', 'Welsh pony', 'medium'], ['mixed-pony', 'Mixed breeding', 'medium']],
  chicken: [['hybrid-layer', 'Hybrid layer', 'small'], ['bantam', 'Bantam', 'small']],
};

const PRODUCT_CATEGORIES = [
  ['food', 'Animal food', 'Complete diets', 'none'],
  ['treats', 'Treats', 'Occasional food rewards', 'none'],
  ['feeding', 'Feeding equipment', 'Bowls, feeders, and water containers', 'none'],
  ['bedding', 'Bedding', 'Substrate and sleeping material', 'none'],
  ['enclosures', 'Cages and enclosures', 'Housing for small animals and birds', 'none'],
  ['aquariums', 'Aquariums', 'Tanks and stands', 'none'],
  ['terrariums', 'Terrariums', 'Vivariums for reptiles and amphibians', 'none'],
  ['grooming', 'Grooming', 'Coat, hoof, and nail care', 'none'],
  ['hygiene', 'Hygiene', 'Cleaning and waste supplies', 'none'],
  ['clothing', 'Clothing', 'Coats and protective wear', 'none'],
  ['collars', 'Collars and harnesses', 'Walking equipment', 'none'],
  ['toys', 'Toys', 'Enrichment and play', 'none'],
  ['training', 'Training equipment', 'Training tools that do not cause harm', 'none'],
  ['transport', 'Transportation equipment', 'Carriers and travel crates', 'none'],
  ['identification', 'Identification', 'Tags and identification accessories', 'none'],
  ['trackers', 'GPS trackers', 'Location devices', 'none'],
  ['feeders', 'Smart feeders', 'Automated feeding devices', 'none'],
  ['cameras', 'Cameras', 'Home monitoring cameras', 'none'],
  ['farm', 'Farm animal equipment', 'Equipment for livestock', 'none'],
  ['equestrian', 'Equestrian equipment', 'Tack and horse-care equipment', 'none'],
  ['veterinary-medicine', 'Veterinary medicines', 'Medicines that require authorization', 'veterinary_medicine'],
];

const CARE = {
  dog: [
    ['food', 'Suitable food', 'essential', 'A complete diet matched to age and size.', 'food', 0, 1],
    ['water', 'Water bowl', 'essential', 'Clean drinking water, checked daily.', 'feeding', 0, 1],
    ['bed', 'Sleeping place', 'essential', 'A dry bed in a quiet place.', 'bedding', 1, 1],
    ['lead', 'Collar or harness and lead', 'essential', 'Equipment for safe control outside.', 'collars', 0, 1],
    ['id', 'Identification', 'recommended', 'An identification tag, and a microchip where recommended.', 'identification', 0, 0],
    ['grooming', 'Grooming tools', 'recommended', 'Tools suited to the coat.', 'grooming', 0, 0],
    ['toy', 'Safe toy', 'optional', 'A toy that cannot be swallowed in pieces.', 'toys', 0, 0],
    ['vet', 'Veterinary appointment', 'professional', 'A first health check with a veterinarian.', null, 0, 0],
  ],
  cat: [
    ['food', 'Suitable food', 'essential', 'A complete cat diet.', 'food', 0, 1],
    ['litter', 'Litter and tray', 'essential', 'A tray and litter the cat will use.', 'hygiene', 1, 1],
    ['carrier', 'Carrier', 'essential', 'A secure carrier for travel and veterinary visits.', 'transport', 0, 1],
    ['scratch', 'Scratching place', 'recommended', 'A legal surface to scratch.', 'toys', 0, 0],
    ['vet', 'Veterinary appointment', 'professional', 'A first health check with a veterinarian.', null, 0, 0],
  ],
  budgerigar: [
    ['cage', 'Suitable enclosure', 'essential', 'An enclosure wide enough for flight, away from kitchens and fumes.', 'enclosures', 1, 1],
    ['food', 'Species-appropriate food', 'essential', 'A seed or pellet mix made for budgerigars, plus suitable greens.', 'food', 0, 1],
    ['perch', 'Safe perches', 'essential', 'Perches of more than one diameter, not sandpaper covers.', 'enclosures', 0, 1],
    ['water', 'Water drinker', 'essential', 'A drinker that stays clean.', 'feeding', 0, 1],
    ['enrichment', 'Foraging toy', 'recommended', 'A toy without loose metal or frayed rope.', 'toys', 0, 0],
  ],
  'freshwater-community-fish': [
    ['tank', 'Aquarium of a suitable size', 'essential', 'A tank large enough for the adult size of every fish that will live in it.', 'aquariums', 1, 1],
    ['filter', 'Filter', 'essential', 'Filtration matched to the tank volume.', 'aquariums', 1, 1],
    ['conditioner', 'Water conditioner', 'essential', 'A product that makes tap water safe for the species.', 'hygiene', 0, 1],
    ['test', 'Water test kit', 'essential', 'Tests for ammonia, nitrite, and nitrate before and after animals are added.', 'hygiene', 1, 1],
    ['food', 'Species-appropriate food', 'essential', 'Food the species can eat.', 'food', 0, 1],
    ['cycle', 'Cycled aquarium', 'essential', 'The aquarium must complete its nitrogen cycle before fish are added.', null, 1, 1],
  ],
  horse: [
    ['forage', 'Forage plan', 'essential', 'Hay or pasture sufficient for the horse.', 'farm', 1, 1],
    ['water', 'Water supply', 'essential', 'Constant clean water.', 'farm', 1, 1],
    ['shelter', 'Shelter and fencing', 'essential', 'Safe fencing and shelter from weather.', 'farm', 1, 1],
    ['farrier', 'Hoof care', 'professional', 'A farrier or trimmer appointment.', null, 0, 0],
    ['vet', 'Veterinary appointment', 'professional', 'A health check, including teeth where due.', null, 0, 0],
  ],
};

const DEFAULT_CARE = [
  ['food', 'Suitable food', 'essential', 'A diet made for this species.', 'food', 0, 1],
  ['housing', 'Suitable housing', 'essential', 'Housing that matches the species and the local climate.', 'enclosures', 1, 1],
  ['water', 'Fresh water', 'essential', 'Clean water available every day.', 'feeding', 0, 1],
];

const PAGES = {
  about: ['About Loving Hearts Pet', 'Loving Hearts Pet brings animal discovery, everyday essentials, and trusted care services together in one place. Our goal is to make every step of welcoming and caring for an animal more thoughtful, informed, and convenient.\n\nPetlov care records help owners keep important details together. They do not replace official veterinary or government documents.'],
  help: ['Help', 'Search the guides for species care, or open a support request from your account.\n\nIf an animal may be injured or acutely ill, contact a veterinarian. Loving Hearts Pet support cannot diagnose or prescribe.'],
  contact: ['Contact', 'Use the support form in your account for orders, listings, and account access.\n\nA public support address will be published with the operating company details before launch.'],
  trust: ['Trust and safety', 'Sellers submit identity, business, and address information before a listing can be reviewed. Listings are not public until they are approved.\n\nYou can report a listing, message, or seller from the item itself. Reports are kept with the moderation record.\n\nPetlov does not list protected wildlife, prohibited species, or animals below the platform minimum transfer age.'],
  welfare: ['Animal welfare', 'An animal purchase on Loving Hearts Pet is not complete at payment. The seller and the buyer both confirm handover, and essential care requirements must be met or evidenced first.\n\nCross-border animal movement is off until a route is approved. Animals are not shipped as ordinary parcels.\n\nMinimum transfer ages are Loving Hearts Pet welfare floors. They are not a statement of the law in every country. A country may require a higher age, a licence, or may prohibit a species. Those rules are configured by administrators and enforced on the server.'],
  terms: ['Terms', 'These terms will name the contracting company before launch. By creating an account you agree to provide accurate information and to use Loving Hearts Pet only for lawful, humane animal care.\n\nListings, prices, and availability are confirmed by the server at checkout. A listing can be withdrawn or suspended.\n\nPayment confirmation comes from the payment provider. A screenshot or a transaction reference typed by a customer does not confirm a payment.'],
  privacy: ['Privacy', 'Loving Hearts Pet stores the account, animal, order, and message records needed to run the marketplace. Payment card numbers are not stored because card payments are not active. Cryptocurrency private keys are never collected.\n\nThe legal entity responsible for personal data, the regions served, and the retention schedule will be published before launch.'],
  payments: ['Payments', 'Available payment methods depend on your country and the type of purchase. The options shown at checkout reflect what is currently available for your location.\n\nCryptocurrency payments are confirmed only after the payment service verifies the transaction. A payment is not complete based on a screenshot or a reference entered by a customer.\n\nAny test payment clearly identified as a test does not transfer real funds.'],
  refunds: ['Refunds and cancellations', 'A refund is recorded against the original order and the ledger. It does not erase the order.\n\nAnimal orders can be stopped before handover where welfare or verification requires it. Payment alone does not transfer ownership.\n\nThe commercial refund window for supplies will be published with the operating company terms. Until then, refunds are handled case by case by a finance administrator.'],
  regions: ['Regions', 'Not every species, seller, or payment method is available in every country. Your country is the country on your account, not an estimate from your network address.\n\nAnimal sales stay disabled for live trade until a region is approved. Cross-border animal transport stays off by default.'],
};

async function seed() {
  const existing = await query('SELECT COUNT(*) AS total FROM roles');
  if (Number(existing[0].total) === 0) {
    for (const currency of CURRENCIES) {
      await query('INSERT IGNORE INTO currencies (code, name, minor_scale, symbol) VALUES (?, ?, ?, ?)', currency);
    }
    for (const country of COUNTRIES) {
      await query('INSERT INTO countries (code, name, default_currency) VALUES (?, ?, ?)', country);
    }
    for (const permission of PERMISSIONS) {
      await query('INSERT INTO permissions (code, description) VALUES (?, ?)', permission);
    }
    for (const role of ROLES) {
      await query('INSERT INTO roles (code, name, description, is_super) VALUES (?, ?, ?, ?)', role.slice(0, 4));
      for (const code of role[4]) {
        await query(
          `INSERT INTO role_permissions (role_id, permission_id)
           SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = ? WHERE r.code = ?`,
          [code, role[0]],
        );
      }
    }
    let sort = 0;
    for (const category of CATEGORIES) {
      sort += 1;
      await query('INSERT INTO animal_categories (slug, name, description, sort_order) VALUES (?, ?, ?, ?)', [...category, sort]);
    }
    for (const species of SPECIES) {
      await query(
        `INSERT INTO animal_species
          (category_id, slug, common_name, scientific_name, commerce_status, min_transfer_age_days, microchip_policy, care_summary, housing_summary)
         SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM animal_categories WHERE slug = ?`,
        [species[1], species[2], species[3], species[4], species[5], species[6], species[7], species[8], species[0]],
      );
    }
    for (const [speciesSlug, breeds] of Object.entries(BREEDS)) {
      for (const breed of breeds) {
        await query(
          `INSERT INTO animal_breeds (species_id, slug, name, adult_size)
           SELECT id, ?, ?, ? FROM animal_species WHERE slug = ?`,
          [breed[0], breed[1], breed[2], speciesSlug],
        );
      }
    }
    for (const category of PRODUCT_CATEGORIES) {
      await query(
        'INSERT INTO product_categories (slug, name, description, regulated_class) VALUES (?, ?, ?, ?)',
        category,
      );
    }
    const speciesRows = await query('SELECT id, slug FROM animal_species WHERE commerce_status = \'permitted\'');
    for (const species of speciesRows) {
      const rules = CARE[species.slug] || DEFAULT_CARE;
      for (const rule of rules) {
        await query(
          `INSERT INTO care_requirements
            (species_id, code, title, tier, description, product_category_id, evidence_required, blocks_handover)
           VALUES (?, ?, ?, ?, ?, (SELECT id FROM product_categories WHERE slug = ?), ?, ?)`,
          [species.id, rule[0], rule[1], rule[2], rule[3], rule[4], rule[5], rule[6]],
        );
      }
    }
    await query(
      `INSERT INTO compliance_rules (code, title, description) VALUES (?, ?, ?)`,
      ['minimum-transfer-age', 'Minimum transfer age', 'Loving Hearts Pet will not list an animal younger than the species minimum transfer age. This is a platform welfare floor, not legal advice.'],
    );
    await query(
      `INSERT INTO system_settings (setting_key, setting_value) VALUES
       ('cross_border_animals', 'false'),
       ('operating_company', 'null'),
       ('launch_regions', '[]')`,
    );
    await query(
      `INSERT INTO payment_providers (code, name, kind, status) VALUES
       ('sandbox', 'Sandbox cryptocurrency', 'crypto', 'sandbox'),
       ('card_processor', 'Card processor', 'card', 'inactive'),
       ('bank', 'Bank transfer', 'bank', 'inactive'),
       ('paypal', 'PayPal', 'wallet', 'inactive'),
       ('apple_pay', 'Apple Pay', 'wallet', 'inactive'),
       ('google_pay', 'Google Pay', 'wallet', 'inactive')`,
    );
    const methods = [
      ['crypto', 'sandbox', 'Cryptocurrency', 'crypto', env.paymentMode === 'sandbox' ? 1 : 0],
      ['card', 'card_processor', 'Credit or debit card', 'card', 0],
      ['bank_transfer', 'bank', 'Bank transfer', 'bank', 0],
      ['paypal', 'paypal', 'PayPal', 'wallet', 0],
      ['apple_pay', 'apple_pay', 'Apple Pay', 'wallet', 0],
      ['google_pay', 'google_pay', 'Google Pay', 'wallet', 0],
    ];
    for (const method of methods) {
      await query(
        `INSERT INTO payment_methods (code, provider_id, name, kind, active)
         SELECT ?, id, ?, ?, ? FROM payment_providers WHERE code = ?`,
        [method[0], method[2], method[3], method[4], method[1]],
      );
    }
    const assets = [
      ['BTC', 'Bitcoin', 8, 'bitcoin', 'Bitcoin'],
      ['ETH', 'Ether', 18, 'ethereum', 'Ethereum'],
      ['USDT', 'Tether', 6, 'ethereum', 'Ethereum'],
      ['USDC', 'USD Coin', 6, 'ethereum', 'Ethereum'],
      ['SOL', 'Solana', 9, 'solana', 'Solana'],
      ['BNB', 'BNB', 18, 'bnb', 'BNB Smart Chain'],
    ];
    const cryptoActive = env.paymentMode === 'sandbox' ? 1 : 0;
    for (const asset of assets) {
      await query(
        'INSERT INTO supported_crypto_assets (code, name, minor_scale, active) VALUES (?, ?, ?, ?)',
        [asset[0], asset[1], asset[2], cryptoActive],
      );
      await query(
        `INSERT INTO supported_crypto_networks (asset_id, code, name, active)
         SELECT id, ?, ?, ? FROM supported_crypto_assets WHERE code = ?`,
        [asset[3], asset[4], cryptoActive, asset[0]],
      );
    }
    const methodRows = await query('SELECT id, code, kind FROM payment_methods');
    for (const country of COUNTRIES) {
      for (const category of ['animal', 'product', 'service', 'any']) {
        for (const method of methodRows) {
          const available = method.kind === 'crypto' && cryptoActive;
          await query(
            `INSERT INTO regional_payment_methods
              (method_id, country_code, currency_code, transaction_category, availability, customer_message)
             VALUES (?, ?, 'USD', ?, ?, ?)`,
            [
              method.id,
              country[0],
              category,
              available ? 'available' : 'inactive',
              available ? '' : 'Currently unavailable in your region.',
            ],
          );
        }
      }
    }
    for (const [slug, page] of Object.entries(PAGES)) {
      await query('INSERT INTO content_pages (slug, locale, title, body) VALUES (?, \'en\', ?, ?)', [slug, page[0], page[1]]);
    }
    await query(
      `INSERT INTO care_guides (slug, locale, species_id, title, body)
       SELECT 'before-you-bring-a-dog-home', 'en', id, 'Before you bring a dog home',
              'Confirm who will walk, feed, and train the dog. Budget for food, preventive veterinary care, and time. Loving Hearts Pet will ask you to resolve essential care items before handover.'
       FROM animal_species WHERE slug = 'dog'`,
    );
    await query(
      `INSERT INTO care_guides (slug, locale, species_id, title, body)
       SELECT 'cycling-an-aquarium', 'en', id, 'Cycling an aquarium',
              'An aquarium needs a working nitrogen cycle before fish are added. Test ammonia, nitrite, and nitrate. Loving Hearts Pet treats a cycled aquarium as essential for fish handover.'
       FROM animal_species WHERE slug = 'freshwater-community-fish'`,
    );
    await query(
      `INSERT INTO email_templates (code, locale, subject, body) VALUES
       ('verify_email', 'en', 'Confirm your Loving Hearts Pet email', 'Your confirmation code is included in the message sent at registration.'),
       ('payment_received', 'en', 'Payment confirmed', 'The payment provider confirmed a payment. Ownership still requires handover.')`,
    );
  }

  if (env) await provisionAdministrator();

  await query(
    `INSERT INTO shipping_rates (country_code, category_id, amount_minor, currency_code, active)
     SELECT c.code, NULL, 600 + MOD(CRC32(c.code), 13) * 100, 'USD', 1
     FROM countries c
     WHERE c.code IN ('US','CA','GB','IE','DE','FR','NL','SE','NO','DK','AU','NZ','JP','SG','AE','NG','ZA','KE','BR','MX') AND NOT EXISTS (
       SELECT 1 FROM shipping_rates s
       WHERE s.country_code = c.code AND s.category_id IS NULL AND s.active = 1
     )`,
  );
}

async function provisionAdministrator() {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) return { skipped: true };
  const email = String(process.env.ADMIN_EMAIL).trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (password.length < 8 || password.length > 200 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('Administrator password must include a letter and a number and be at least 8 characters.');
  }
  const rows = await query('SELECT id, email, password_hash FROM users WHERE email IN (?, ?)', [email, 'admin@petlov.local']);
  const target = rows.find((row) => row.email === email);
  const legacy = rows.find((row) => row.email === 'admin@petlov.local');
  if (target && legacy && String(target.id) !== String(legacy.id)) {
    throw new Error('The administrator email is already used by a different account.');
  }
  const existing = target || legacy;
  if (!existing) {
    const hash = await bcrypt.hash(password, 12);
    const created = await query(
      `INSERT INTO users (public_id, email, password_hash, status, email_verified_at, country_code)
       VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP(3), 'US')`,
      [uuid(), email, hash],
    );
    await query('INSERT INTO user_profiles (user_id, display_name, experience_level) VALUES (?, ?, \'professional\')', [
      created.insertId, process.env.ADMIN_NAME || 'Platform administrator',
    ]);
    await query(
      `INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE code = 'super_admin'`,
      [created.insertId],
    );
    return { created: true, id: created.insertId };
  }
  const samePassword = await bcrypt.compare(password, existing.password_hash);
  if (existing.email !== email || !samePassword) {
    const hash = samePassword ? existing.password_hash : await bcrypt.hash(password, 12);
    await query('UPDATE users SET email = ?, password_hash = ? WHERE id = ?', [email, hash, existing.id]);
    if (!samePassword) {
      await query(
        `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'password_reset'
         WHERE user_id = ? AND revoked_at IS NULL`,
        [existing.id],
      );
    }
  }
  const profile = await query('SELECT user_id FROM user_profiles WHERE user_id = ?', [existing.id]);
  if (!profile.length) {
    await query('INSERT INTO user_profiles (user_id, display_name, experience_level) VALUES (?, ?, \'professional\')', [
      existing.id, process.env.ADMIN_NAME || 'Platform administrator',
    ]);
  }
  const role = await query(
    `SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ? AND r.code = 'super_admin'`,
    [existing.id],
  );
  if (!role.length) {
    await query(
      `INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE code = 'super_admin'`,
      [existing.id],
    );
  }
  return { updated: true, id: existing.id };
}

if (require.main === module) {
  seed().then(() => process.exit(0)).catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exit(1);
  });
}

module.exports = { seed, provisionAdministrator };
