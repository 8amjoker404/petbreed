const fs = require('fs');
const path = require('path');
const { query, pool } = require('../src/config/db');

const ROOT = path.resolve(__dirname, '../../frontend/public/media/catalogue');
const MANIFEST = path.join(ROOT, 'catalogue.json');

async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const speciesRows = await query(`SELECT s.id species_id, s.slug species_slug, s.category_id, c.slug category_slug
    FROM animal_species s JOIN animal_categories c ON c.id=s.category_id
    WHERE s.is_active=1 AND s.commerce_status='permitted'`);
  const breedRows = await query(`SELECT b.id breed_id,b.slug breed_slug,s.id species_id,s.slug species_slug,s.category_id
    FROM animal_breeds b JOIN animal_species s ON s.id=b.species_id
    WHERE b.is_active=1 AND s.is_active=1 AND s.commerce_status='permitted'`);
  const species = new Map(speciesRows.map(row => [row.species_slug, row]));
  const breeds = new Map(breedRows.map(row => [row.species_slug + '/' + row.breed_slug, row]));
  let imported=0, skipped=0, updated=0;
  async function save(records, owner, breedId=null) {
    for (let index=0; index<records.length; index++) {
      const photo=records[index];
      const relative=String(photo.src || '').replace(/^\/media\/catalogue\//,'');
      if (!relative || relative.includes('..') || path.isAbsolute(relative)) { skipped++; continue; }
      const absolute=path.resolve(ROOT, relative);
      if (!absolute.startsWith(ROOT + path.sep) || !fs.existsSync(absolute)) { skipped++; continue; }
      const ext=path.extname(absolute).toLowerCase();
      const mime=ext==='.png'?'image/png':ext==='.webp'?'image/webp':ext==='.jpg'||ext==='.jpeg'?'image/jpeg':null;
      if (!mime) { skipped++; continue; }
      const rights=photo.license==='verification-required'?'pending_review':
        /^(CC0|Public domain|CC BY(?:-SA)?)/i.test(photo.license || '') ? 'approved' : 'pending_review';
      const result=await query(`INSERT INTO catalogue_media
        (category_id,species_id,breed_id,storage_key,mime_type,alt_text,title,photographer,license_name,license_url,source_url,rights_status,sort_order,is_active)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)
        ON DUPLICATE KEY UPDATE
          alt_text=VALUES(alt_text),title=VALUES(title),photographer=VALUES(photographer),
          license_name=VALUES(license_name),license_url=VALUES(license_url),source_url=VALUES(source_url),
          rights_status=VALUES(rights_status),sort_order=VALUES(sort_order),is_active=1`,
      [owner.category_id,owner.species_id,breedId,relative,mime,String(photo.alt||'Animal photograph').slice(0,500),
       String(photo.title||'').slice(0,255)||null,String(photo.artist||'').slice(0,500)||null,
       String(photo.license||'').slice(0,120)||null,String(photo.licenseUrl||'').slice(0,500)||null,
       String(photo.source||'').slice(0,1000)||null,rights,index]);
      if (result.affectedRows===1) imported++; else updated++;
    }
  }
  for (const [slug,records] of Object.entries(manifest.species||{})) {
    const owner=species.get(slug); if (!owner) continue;
    await save(records,owner,null);
  }
  for (const [key,records] of Object.entries(manifest.breeds||{})) {
    const owner=breeds.get(key); if (!owner) continue;
    await save(records,owner,owner.breed_id);
  }
  const counts=await query(`SELECT COUNT(*) total,
    SUM(rights_status='approved') approved_rights,
    SUM(rights_status='pending_review') pending_rights,
    COUNT(DISTINCT species_id) pictured_species,
    COUNT(DISTINCT breed_id) pictured_breeds
    FROM catalogue_media WHERE is_active=1`);
  console.log(JSON.stringify({imported,updated,skipped,...counts[0]},null,2));
}
main().catch(error=>{console.error(error.stack||error);process.exitCode=1;}).finally(()=>pool.end());
