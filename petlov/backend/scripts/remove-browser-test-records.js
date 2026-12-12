/**
 * Removes records created by the browser suite from the customer database.
 * A row is removed only when its email, description, or generated name shows
 * that the suite created it. Sample catalogue listings are left in place.
 */
const fs = require('fs');
const path = require('path');
const { query, pool } = require('../src/config/db');

const TEST_SENTENCE = 'was supplied with a recorded birth date, sex and asking price';

async function ids(sql, params = []) {
  const rows = await query(sql, params);
  return rows.map((row) => row.id);
}

async function removeIn(table, column, values) {
  if (!values.length) return 0;
  const result = await query(
    `DELETE FROM ${table} WHERE ${column} IN (${values.map(() => '?').join(',')})`,
    values,
  );
  return result.affectedRows || 0;
}

async function main() {
  const users = await query('SELECT id, email FROM users WHERE email LIKE ?', ['%@petlov.test']);
  const userIds = users.map((row) => row.id);
  const listings = await query(
    `SELECT l.id, l.public_id, a.id AS animal_id, m.storage_key
     FROM animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     LEFT JOIN users u ON u.id = l.created_by
     LEFT JOIN animal_listing_media m ON m.listing_id = l.id
     WHERE l.catalogue_media_id IS NULL
       AND (
         l.description LIKE ?
         OR a.name REGEXP '[0-9]{13}-[0-9]+'
         OR (a.name = 'Moss' AND u.email LIKE '%@petlov.test')
       )`,
    [`%${TEST_SENTENCE}%`],
  );
  const listingIds = [...new Set(listings.map((row) => row.id))];
  const animalIds = [...new Set(listings.map((row) => row.animal_id))];
  const mediaKeys = [...new Set(listings.map((row) => row.storage_key).filter((key) => key && !String(key).startsWith('catalogue/')))];
  if (!listingIds.length && !userIds.length) {
    const referenced = new Set((await query('SELECT storage_key FROM animal_listing_media')).map((row) => row.storage_key));
    const listingUploads = path.resolve(__dirname, '../uploads/listings');
    let files = 0;
    if (fs.existsSync(listingUploads)) {
      for (const name of fs.readdirSync(listingUploads)) {
        if (!referenced.has(`listings/${name}`)) {
          fs.unlinkSync(path.join(listingUploads, name));
          files += 1;
        }
      }
    }
    const samples = await query("SELECT COUNT(*) AS total FROM animal_listings WHERE status = 'published' AND catalogue_media_id IS NOT NULL");
    console.log(JSON.stringify({ removedListings: 0, removedUsers: 0, orphanMediaFiles: files, publishedSamples: Number(samples[0].total) }));
    await pool.end();
    return;
  }
  const orderIds = await ids(
    `SELECT DISTINCT o.id FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.user_id IN (${userIds.length ? userIds.map(() => '?').join(',') : 'NULL'})
        OR oi.listing_id IN (${listingIds.length ? listingIds.map(() => '?').join(',') : 'NULL'})`,
    [...userIds, ...listingIds],
  );
  const sellerOrderIds = orderIds.length
    ? await ids(`SELECT id FROM seller_orders WHERE order_id IN (${orderIds.map(() => '?').join(',')})`, orderIds)
    : [];
  const intentIds = orderIds.length
    ? await ids(`SELECT id FROM payment_intents WHERE order_id IN (${orderIds.map(() => '?').join(',')})`, orderIds)
    : [];
  const orgIds = userIds.length
    ? await ids(
      `SELECT id FROM organizations WHERE owner_user_id IN (${userIds.map(() => '?').join(',')}) OR name LIKE 'Quinn Gerbils %'`,
      userIds,
    )
    : await ids("SELECT id FROM organizations WHERE name LIKE 'Quinn Gerbils %'");
  const conversationIds = userIds.length
    ? await ids(
      `SELECT DISTINCT conversation_id AS id FROM conversation_participants WHERE user_id IN (${userIds.map(() => '?').join(',')})`,
      userIds,
    )
    : [];
  const orderPublicIds = orderIds.length
    ? (await query(`SELECT public_id FROM orders WHERE id IN (${orderIds.map(() => '?').join(',')})`, orderIds)).map((row) => row.public_id)
    : [];

  const removed = {};
  if (intentIds.length) {
    removed.reconciliation = await removeIn('reconciliation_records', 'intent_id', intentIds);
    removed.quotes = await removeIn('payment_quotes', 'intent_id', intentIds);
    const refundIds = await ids(`SELECT id FROM payment_refunds WHERE intent_id IN (${intentIds.map(() => '?').join(',')})`, intentIds);
    const refundPublic = refundIds.length
      ? (await query(`SELECT public_id FROM payment_refunds WHERE id IN (${refundIds.map(() => '?').join(',')})`, refundIds)).map((row) => row.public_id)
      : [];
    const ledgerRefs = [...orderPublicIds, ...refundPublic];
    if (ledgerRefs.length) {
      const ledgerIds = await ids(
        `SELECT id FROM ledger_transactions WHERE reference_id IN (${ledgerRefs.map(() => '?').join(',')})`,
        ledgerRefs,
      );
      removed.ledgerEntries = await removeIn('ledger_entries', 'transaction_id', ledgerIds);
      removed.ledger = await removeIn('ledger_transactions', 'id', ledgerIds);
    }
    removed.refunds = await removeIn('payment_refunds', 'intent_id', intentIds);
    const txIds = await ids(`SELECT id FROM payment_transactions WHERE intent_id IN (${intentIds.map(() => '?').join(',')})`, intentIds);
    removed.allocations = await removeIn('payment_allocations', 'transaction_id', txIds);
    removed.transactions = await removeIn('payment_transactions', 'id', txIds);
    removed.intents = await removeIn('payment_intents', 'id', intentIds);
  }
  if (sellerOrderIds.length) {
    const shipmentIds = await ids(`SELECT id FROM shipments WHERE seller_order_id IN (${sellerOrderIds.map(() => '?').join(',')})`, sellerOrderIds);
    removed.shipmentEvents = await removeIn('shipment_events', 'shipment_id', shipmentIds);
    removed.shipments = await removeIn('shipments', 'id', shipmentIds);
    removed.settlementItems = await removeIn('settlement_items', 'seller_order_id', sellerOrderIds);
  }
  if (orderIds.length) {
    const itemIds = await ids(`SELECT id FROM order_items WHERE order_id IN (${orderIds.map(() => '?').join(',')})`, orderIds);
    removed.returns = await removeIn('returns', 'order_item_id', itemIds);
    removed.reviews = await removeIn('reviews', 'order_item_id', itemIds);
    removed.transfers = await removeIn('animal_transfers', 'order_id', orderIds);
    removed.orderItems = await removeIn('order_items', 'order_id', orderIds);
    removed.orderHistory = await removeIn('order_status_history', 'order_id', orderIds);
    removed.sellerOrders = await removeIn('seller_orders', 'order_id', orderIds);
    removed.orders = await removeIn('orders', 'id', orderIds);
  }
  if (listingIds.length) {
    removed.reservations = await removeIn('animal_reservations', 'listing_id', listingIds);
    removed.listingMedia = await removeIn('animal_listing_media', 'listing_id', listingIds);
    removed.listingHistory = await removeIn('listing_status_history', 'listing_id', listingIds);
    const packageIds = await ids(`SELECT id FROM customer_care_packages WHERE listing_id IN (${listingIds.map(() => '?').join(',')})`, listingIds);
    removed.careItems = await removeIn('customer_care_package_items', 'package_id', packageIds);
    removed.carePackages = await removeIn('customer_care_packages', 'id', packageIds);
    removed.cartItems = await removeIn('cart_items', 'listing_id', listingIds);
    removed.wishlistItems = await removeIn('wishlist_items', 'listing_id', listingIds);
    removed.adoptionApplications = await removeIn('adoption_applications', 'listing_id', listingIds);
    removed.transport = await removeIn('transport_bookings', 'listing_id', listingIds);
    removed.listings = await removeIn('animal_listings', 'id', listingIds);
  }
  if (animalIds.length) {
    removed.owners = await removeIn('animal_owners', 'animal_record_id', animalIds);
    removed.ownership = await removeIn('animal_ownership_history', 'animal_record_id', animalIds);
    removed.animals = await removeIn('animal_records', 'id', animalIds);
  }
  if (conversationIds.length) {
    const messageIds = await ids(`SELECT id FROM messages WHERE conversation_id IN (${conversationIds.map(() => '?').join(',')})`, conversationIds);
    removed.messageReports = await removeIn('message_reports', 'message_id', messageIds);
    removed.messages = await removeIn('messages', 'id', messageIds);
    removed.participants = await removeIn('conversation_participants', 'conversation_id', conversationIds);
    removed.conversations = await removeIn('conversations', 'id', conversationIds);
  }
  if (userIds.length) {
    const ticketIds = await ids(`SELECT id FROM support_tickets WHERE user_id IN (${userIds.map(() => '?').join(',')})`, userIds);
    removed.supportMessages = await removeIn('support_messages', 'ticket_id', ticketIds);
    removed.support = await removeIn('support_tickets', 'id', ticketIds);
    const noteIds = await ids(`SELECT id FROM notifications WHERE user_id IN (${userIds.map(() => '?').join(',')})`, userIds);
    removed.outbox = await removeIn('notification_outbox', 'notification_id', noteIds);
    removed.notifications = await removeIn('notifications', 'id', noteIds);
    const cartIds = await ids(`SELECT id FROM carts WHERE user_id IN (${userIds.map(() => '?').join(',')})`, userIds);
    removed.cartItems = await removeIn('cart_items', 'cart_id', cartIds);
    removed.carts = await removeIn('carts', 'id', cartIds);
    const wishlistIds = await ids(`SELECT id FROM wishlists WHERE user_id IN (${userIds.map(() => '?').join(',')})`, userIds);
    removed.wishlistItemsByUser = await removeIn('wishlist_items', 'wishlist_id', wishlistIds);
    removed.wishlists = await removeIn('wishlists', 'id', wishlistIds);
    removed.sessions = await removeIn('sessions', 'user_id', userIds);
    removed.verificationCodes = await removeIn('email_verification_codes', 'user_id', userIds);
    removed.roles = await removeIn('user_roles', 'user_id', userIds);
    removed.profiles = await removeIn('user_profiles', 'user_id', userIds);
    removed.addresses = await removeIn('user_addresses', 'user_id', userIds);
    if (orgIds.length) {
      const memberIds = await ids(`SELECT id FROM organization_members WHERE organization_id IN (${orgIds.map(() => '?').join(',')})`, orgIds);
      removed.memberPermissions = await removeIn('organization_member_permissions', 'member_id', memberIds);
      removed.members = await removeIn('organization_members', 'id', memberIds);
      const requestIds = await ids(`SELECT id FROM verification_requests WHERE organization_id IN (${orgIds.map(() => '?').join(',')})`, orgIds);
      removed.verificationDocuments = await removeIn('verification_documents', 'request_id', requestIds);
      removed.verification = await removeIn('verification_requests', 'id', requestIds);
      removed.capabilities = await removeIn('organization_capabilities', 'organization_id', orgIds);
      removed.organizations = await removeIn('organizations', 'id', orgIds);
    }
    const reserved = await query(
      `SELECT DISTINCT l.id FROM animal_listings l
       JOIN animal_reservations r ON r.listing_id = l.id
       WHERE r.user_id IN (${userIds.map(() => '?').join(',')}) AND l.catalogue_media_id IS NOT NULL AND l.status = 'reserved'`,
      userIds,
    );
    removed.buyerReservations = await removeIn('animal_reservations', 'user_id', userIds);
    if (reserved.length) {
      await query(
        `UPDATE animal_listings SET status = 'published' WHERE id IN (${reserved.map(() => '?').join(',')}) AND status = 'reserved'`,
        reserved.map((row) => row.id),
      );
    }
    await query(`UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id IN (${userIds.map(() => '?').join(',')})`, userIds);
    await query(`UPDATE verification_requests SET reviewer_id = NULL WHERE reviewer_id IN (${userIds.map(() => '?').join(',')})`, userIds);
    const userRefs = await query(
      `SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'users' AND REFERENCED_COLUMN_NAME = 'id'`,
    );
    for (const ref of userRefs) {
      if (ref.TABLE_NAME === 'users') continue;
      removed[`${ref.TABLE_NAME}.${ref.COLUMN_NAME}`] = await removeIn(ref.TABLE_NAME, ref.COLUMN_NAME, userIds);
    }
    removed.users = await removeIn('users', 'id', userIds);
  }
  const uploadRoot = path.resolve(__dirname, '../uploads');
  let files = 0;
  for (const key of mediaKeys) {
    const full = path.resolve(uploadRoot, key);
    if (full.startsWith(`${uploadRoot}${path.sep}`) && fs.existsSync(full)) {
      fs.unlinkSync(full);
      files += 1;
    }
  }
  const referenced = new Set((await query('SELECT storage_key FROM animal_listing_media')).map((row) => row.storage_key));
  const listingUploads = path.join(uploadRoot, 'listings');
  if (fs.existsSync(listingUploads)) {
    for (const name of fs.readdirSync(listingUploads)) {
      const key = `listings/${name}`;
      if (!referenced.has(key)) {
        fs.unlinkSync(path.join(listingUploads, name));
        files += 1;
      }
    }
  }
  const samples = await query("SELECT COUNT(*) AS total FROM animal_listings WHERE status = 'published' AND catalogue_media_id IS NOT NULL");
  const remainingGenuine = await query('SELECT COUNT(*) AS total FROM animal_listings WHERE catalogue_media_id IS NULL');
  console.log(JSON.stringify({
    removed,
    mediaFiles: files,
    publishedSamples: Number(samples[0].total),
    remainingGenuine: Number(remainingGenuine[0].total),
  }, null, 2));
  if (Number(samples[0].total) !== 485) throw new Error(`Catalogue listings changed: ${samples[0].total}`);
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
