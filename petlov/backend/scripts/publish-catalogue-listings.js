const { query, pool } = require('../src/config/db');

// Catalogue images are reference media, not individual animals offered for sale.
// Never generate identities, ages, sex, weights, locations, health claims, or prices
// from a reference photograph. Real listings are created through listingService.
async function main() {
  const [photos] = await query("SELECT COUNT(*) AS total FROM catalogue_media WHERE is_active = 1 AND rights_status = 'approved'");
  const [listings] = await query("SELECT COUNT(*) AS total FROM animal_listings WHERE catalogue_media_id IS NOT NULL AND status IN ('published','reserved')");
  console.log(JSON.stringify({
    published: 0,
    approvedReferencePhotographs: Number(photos.total),
    catalogueDerivedLiveListings: Number(listings.total),
    message: 'Reference photographs are not sale listings. Publish an individual animal only with its actual details and asking price.',
  }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
}).finally(() => pool.end());
