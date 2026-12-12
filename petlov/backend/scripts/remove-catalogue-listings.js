const { query, withTransaction, pool } = require('../src/config/db');

// Removes listings that were generated from catalogue reference photographs.
// Catalogue media rows and files stay. Listings with an order or a transfer stay,
// and are withdrawn so they are no longer offered as animals for sale.

async function removeOne(connection, listing) {
  const packages = await connection.query('SELECT id FROM customer_care_packages WHERE listing_id = ?', [listing.id]);
  for (const pack of packages[0]) {
    await connection.query('DELETE FROM customer_care_package_items WHERE package_id = ?', [pack.id]);
  }
  await connection.query('DELETE FROM customer_care_packages WHERE listing_id = ?', [listing.id]);
  await connection.query('DELETE FROM animal_reservations WHERE listing_id = ?', [listing.id]);
  await connection.query('DELETE FROM animal_listing_media WHERE listing_id = ?', [listing.id]);
  await connection.query('DELETE FROM listing_status_history WHERE listing_id = ?', [listing.id]);
  await connection.query('DELETE FROM wishlist_items WHERE listing_id = ?', [listing.id]);
  await connection.query('DELETE FROM cart_items WHERE listing_id = ?', [listing.id]);
  const applications = await connection.query('SELECT id FROM adoption_applications WHERE listing_id = ?', [listing.id]);
  for (const application of applications[0]) {
    await connection.query('DELETE FROM adoption_agreements WHERE application_id = ?', [application.id]);
  }
  await connection.query('DELETE FROM adoption_applications WHERE listing_id = ?', [listing.id]);
  await connection.query('DELETE FROM transport_bookings WHERE listing_id = ?', [listing.id]);
  await connection.query('DELETE FROM animal_listings WHERE id = ?', [listing.id]);

  const remaining = await connection.query('SELECT id FROM animal_listings WHERE animal_record_id = ?', [listing.animal_record_id]);
  if (remaining[0].length) return;
  const bookings = await connection.query('SELECT id FROM service_bookings WHERE animal_record_id = ? LIMIT 1', [listing.animal_record_id]);
  if (bookings[0].length) return;
  const schedules = await connection.query('SELECT id FROM animal_care_schedules WHERE animal_record_id = ?', [listing.animal_record_id]);
  for (const schedule of schedules[0]) {
    await connection.query('DELETE FROM care_reminders WHERE schedule_id = ?', [schedule.id]);
  }
  await connection.query('DELETE FROM animal_care_schedules WHERE animal_record_id = ?', [listing.animal_record_id]);
  await connection.query('DELETE FROM animal_weight_records WHERE animal_record_id = ?', [listing.animal_record_id]);
  await connection.query('DELETE FROM animal_vaccinations WHERE animal_record_id = ?', [listing.animal_record_id]);
  await connection.query('DELETE FROM animal_health_records WHERE animal_record_id = ?', [listing.animal_record_id]);
  await connection.query('DELETE FROM animal_documents WHERE animal_record_id = ?', [listing.animal_record_id]);
  await connection.query('DELETE FROM animal_ownership_history WHERE animal_record_id = ?', [listing.animal_record_id]);
  await connection.query('DELETE FROM animal_owners WHERE animal_record_id = ?', [listing.animal_record_id]);
  await connection.query('DELETE FROM animal_records WHERE id = ?', [listing.animal_record_id]);
}

async function main() {
  const listings = await query(
    'SELECT id, animal_record_id FROM animal_listings WHERE catalogue_media_id IS NOT NULL',
  );
  let removed = 0;
  let kept = 0;
  for (const listing of listings) {
    const orders = await query('SELECT id FROM order_items WHERE listing_id = ? LIMIT 1', [listing.id]);
    const transfers = await query('SELECT id FROM animal_transfers WHERE listing_id = ? LIMIT 1', [listing.id]);
    if (orders.length || transfers.length) {
      await query(
        `UPDATE animal_listings SET status = 'withdrawn'
         WHERE id = ? AND status NOT IN ('withdrawn', 'transferred', 'sold')`,
        [listing.id],
      );
      kept += 1;
      continue;
    }
    await withTransaction(async (connection) => {
      await removeOne(connection, listing);
    });
    removed += 1;
  }
  const left = await query('SELECT COUNT(*) AS total FROM animal_listings WHERE catalogue_media_id IS NOT NULL');
  console.log(JSON.stringify({ examined: listings.length, removed, kept, remaining: Number(left[0].total) }));
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
