const fs = require('fs');
const path = require('path');
const { query, pool } = require('../src/config/db');
const out = path.resolve(__dirname, '../../frontend/public/media/catalogue');
const manifestPath = path.join(out, 'catalogue.json');
async function main() {
  const previous = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const metadata = new Map();
  for (const collection of [previous.species || {}, previous.breeds || {}]) {
    for (const photos of Object.values(collection)) for (const photo of photos) metadata.set(photo.src, photo);
  }
  const rows = await query(`SELECT c.slug category_slug,c.name category_name,s.slug species_slug,s.common_name,
    b.slug breed_slug,b.name breed_name
    FROM animal_categories c JOIN animal_species s ON s.category_id=c.id
    LEFT JOIN animal_breeds b ON b.species_id=s.id AND b.is_active=1
    WHERE c.is_active=1 AND s.is_active=1 AND s.commerce_status='permitted'
    ORDER BY c.sort_order,s.common_name,b.name`);
  const species = new Map(), breeds = [];
  for (const row of rows) {
    if (!species.has(row.species_slug)) species.set(row.species_slug, row);
    if (row.breed_slug) breeds.push(row);
  }
  const files = fs.readdirSync(out).filter(file => /\.(jpe?g|png|webp)$/i.test(file));
  const used = new Set();
  function photos(prefix, label) {
    const matches = files.filter(file => file.toLowerCase().startsWith(prefix.toLowerCase() + '-') &&
      new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-\\d+\\.(jpe?g|png|webp)$', 'i').test(file));
    const records = [];
    for (const file of matches.sort()) {
      const src = '/media/catalogue/' + file;
      if (used.has(src)) continue;
      used.add(src);
      const old = metadata.get(src);
      records.push(old || {
        src, alt: label + ' photograph', title: file,
        artist: 'Credit details to be restored', license: 'verification-required', licenseUrl: '', source: '',
        rightsStatus: 'Needs original source and licence verification before commercial launch'
      });
      if (records.length >= 12) break;
    }
    return records;
  }
  const next = {
    generatedAt: new Date().toISOString(),
    storage: 'Local Petlov photo library. Files are served from Petlov public media, not remote hotlinks.',
    policy: 'Real photographs only. Existing records retain their original credits and licence metadata. Legacy files without recoverable source records are explicitly marked for rights verification.',
    categories: {}, species: {}, breeds: {}
  };
  for (const [slug, row] of species) {
    const records = photos(slug, row.common_name);
    next.species[slug] = records;
    (next.categories[row.category_slug] ||= []).push({ slug, name: row.common_name, images: records });
  }
  for (const row of breeds) {
    const prefix = row.species_slug + '-' + row.breed_slug;
    next.breeds[row.species_slug + '/' + row.breed_slug] = photos(prefix, row.breed_name);
  }
  fs.writeFileSync(manifestPath, JSON.stringify(next, null, 2));
  const summary = Object.entries(next.categories).map(([category, items]) => ({
    category, species: items.length, photos: items.reduce((sum, item) => sum + item.images.length, 0),
    pictured: items.filter(item => item.images.length).length
  }));
  console.log(JSON.stringify({ species: Object.keys(next.species).length, speciesWithPhotos: Object.values(next.species).filter(x => x.length).length,
    breeds: Object.keys(next.breeds).length, breedsWithPhotos: Object.values(next.breeds).filter(x => x.length).length,
    totalPhotos: [...Object.values(next.species), ...Object.values(next.breeds)].reduce((n, x) => n + x.length, 0),
    rightsVerificationRequired: [...Object.values(next.species), ...Object.values(next.breeds)].flat().filter(x => x.license === 'verification-required').length,
    categories: summary, manifest: manifestPath }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
