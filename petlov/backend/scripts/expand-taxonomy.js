const { query, pool } = require('../src/config/db');

const additions = {
  dogs: [
    ['golden-retriever','Golden retriever','Canis lupus familiaris'],
    ['french-bulldog','French bulldog','Canis lupus familiaris'],
    ['beagle','Beagle','Canis lupus familiaris'],
    ['border-collie','Border collie','Canis lupus familiaris'],
    ['dachshund','Dachshund','Canis lupus familiaris'],
    ['shih-tzu','Shih Tzu','Canis lupus familiaris'],
    ['boxer','Boxer','Canis lupus familiaris'],
  ],
  cats: [
    ['maine-coon','Maine Coon','Felis catus'],
    ['siamese-cat','Siamese','Felis catus'],
    ['persian-cat','Persian','Felis catus'],
    ['ragdoll-cat','Ragdoll','Felis catus'],
    ['british-shorthair','British Shorthair','Felis catus'],
    ['bengal-cat','Bengal','Felis catus'],
  ],
  birds: [
    ['canary','Canary','Serinus canaria domestica'],
    ['lovebird','Lovebird','Agapornis spp.'],
    ['finch','Finch','Estrildidae spp.'],
    ['conure','Conure','Aratinga spp.'],
    ['african-grey-parrot','African grey parrot','Psittacus erithacus'],
    ['domestic-pigeon','Domestic pigeon','Columba livia domestica'],
  ],
  rabbits: [
    ['netherland-dwarf-rabbit','Netherland Dwarf rabbit','Oryctolagus cuniculus'],
    ['holland-lop-rabbit','Holland Lop rabbit','Oryctolagus cuniculus'],
    ['rex-rabbit','Rex rabbit','Oryctolagus cuniculus'],
    ['lionhead-rabbit','Lionhead rabbit','Oryctolagus cuniculus'],
  ],
  hamsters: [
    ['dwarf-hamster','Dwarf hamster','Phodopus spp.'],
    ['roborovski-hamster','Roborovski hamster','Phodopus roborovskii'],
    ['chinese-hamster','Chinese hamster','Cricetulus griseus'],
  ],
  'guinea-pigs': [
    ['abyssinian-guinea-pig','Abyssinian guinea pig','Cavia porcellus'],
    ['american-guinea-pig','American guinea pig','Cavia porcellus'],
    ['peruvian-guinea-pig','Peruvian guinea pig','Cavia porcellus'],
    ['teddy-guinea-pig','Teddy guinea pig','Cavia porcellus'],
  ],
  ferrets: [
    ['sable-ferret','Sable ferret','Mustela putorius furo'],
    ['albino-ferret','Albino ferret','Mustela putorius furo'],
    ['black-footed-ferret','Domestic ferret varieties','Mustela putorius furo'],
  ],
  'small-mammals': [
    ['gerbil','Mongolian gerbil','Meriones unguiculatus'],
    ['chinchilla','Chinchilla','Chinchilla lanigera'],
    ['degu','Degu','Octodon degus'],
    ['hedgehog','African pygmy hedgehog','Atelerix albiventris'],
    ['sugar-glider','Sugar glider','Petaurus breviceps'],
    ['fancy-mouse','Fancy mouse','Mus musculus domesticus'],
  ],
  'freshwater-fish': [
    ['betta','Betta fish','Betta splendens'],
    ['guppy','Guppy','Poecilia reticulata'],
    ['neon-tetra','Neon tetra','Paracheirodon innesi'],
    ['molly','Molly','Poecilia sphenops'],
    ['platy','Platy','Xiphophorus maculatus'],
    ['angelfish','Freshwater angelfish','Pterophyllum scalare'],
    ['corydoras','Corydoras catfish','Corydoras spp.'],
  ],
  'marine-fish': [
    ['royal-gramma','Royal gramma','Gramma loreto'],
    ['firefish','Firefish goby','Nemateleotris magnifica'],
    ['blue-tang','Blue tang','Paracanthurus hepatus'],
    ['cardinalfish','Banggai cardinalfish','Pterapogon kauderni'],
    ['watchman-goby','Watchman goby','Cryptocentrus cinctus'],
  ],
  reptiles: [
    ['leopard-gecko','Leopard gecko','Eublepharis macularius'],
    ['crested-gecko','Crested gecko','Correlophus ciliatus'],
    ['corn-snake','Corn snake','Pantherophis guttatus'],
    ['blue-tongue-skink','Blue-tongued skink','Tiliqua scincoides'],
    ['uromastyx','Uromastyx','Uromastyx spp.'],
    ['hermanns-tortoise','Hermann’s tortoise','Testudo hermanni'],
  ],
  horses: [
    ['arabian-horse','Arabian horse','Equus ferus caballus'],
    ['quarter-horse','American Quarter Horse','Equus ferus caballus'],
    ['appaloosa','Appaloosa','Equus ferus caballus'],
    ['friesian-horse','Friesian horse','Equus ferus caballus'],
  ],
  ponies: [
    ['shetland-pony','Shetland pony','Equus ferus caballus'],
    ['connemara-pony','Connemara pony','Equus ferus caballus'],
    ['dartmoor-pony','Dartmoor pony','Equus ferus caballus'],
  ],
  goats: [
    ['boer-goat','Boer goat','Capra hircus'],
    ['nigerian-dwarf-goat','Nigerian Dwarf goat','Capra hircus'],
    ['pygmy-goat','Pygmy goat','Capra hircus'],
    ['saanen-goat','Saanen goat','Capra hircus'],
  ],
  sheep: [
    ['dorper-sheep','Dorper sheep','Ovis aries'],
    ['merino-sheep','Merino sheep','Ovis aries'],
    ['suffolk-sheep','Suffolk sheep','Ovis aries'],
    ['jacob-sheep','Jacob sheep','Ovis aries'],
  ],
  cattle: [
    ['holstein-cattle','Holstein cattle','Bos taurus'],
    ['jersey-cattle','Jersey cattle','Bos taurus'],
    ['angus-cattle','Angus cattle','Bos taurus'],
    ['hereford-cattle','Hereford cattle','Bos taurus'],
  ],
  poultry: [
    ['turkey','Domestic turkey','Meleagris gallopavo'],
    ['quail','Domestic quail','Coturnix japonica'],
    ['goose','Domestic goose','Anser anser domesticus'],
    ['guinea-fowl','Helmeted guinea fowl','Numida meleagris'],
    ['silkie-chicken','Silkie chicken','Gallus gallus domesticus'],
  ],
  'other-domestic': [
    ['alpaca','Alpaca','Vicugna pacos'],
    ['llama','Llama','Lama glama'],
    ['donkey','Domestic donkey','Equus africanus asinus'],
    ['camel','Dromedary camel','Camelus dromedarius'],
    ['domestic-pigeon-other','Domestic pigeon varieties','Columba livia domestica'],
  ],
};

const care = 'Species-appropriate care, diet, daily observation, and access to a qualified veterinarian are essential.';
const housing = 'Provide secure, species-appropriate housing with adequate space, enrichment, clean water, and shelter.';

async function main() {
  for (const [categorySlug, entries] of Object.entries(additions)) {
    for (const [slug, name, scientific] of entries) {
      await query(
        `INSERT INTO animal_species
          (category_id, slug, common_name, scientific_name, commerce_status, min_transfer_age_days, microchip_policy, care_summary, housing_summary, is_active)
         SELECT id, ?, ?, ?, 'permitted', 0, 'optional', ?, ?, 1
         FROM animal_categories WHERE slug = ?
         ON DUPLICATE KEY UPDATE common_name = VALUES(common_name), is_active = 1`,
        [slug, name, scientific, care, housing, categorySlug],
      );
    }
  }
  const counts = await query(`SELECT c.name, COUNT(s.id) AS species_count
    FROM animal_categories c LEFT JOIN animal_species s ON s.category_id=c.id
    AND s.is_active=1 AND s.commerce_status='permitted'
    WHERE c.is_active=1 GROUP BY c.id ORDER BY c.sort_order`);
  for (const row of counts) console.log(`${row.name}: ${row.species_count} species`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
