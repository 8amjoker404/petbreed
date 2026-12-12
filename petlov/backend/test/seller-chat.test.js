const assert = require('assert/strict');
const chat = require('../src/services/conversationService');
const { query, pool } = require('../src/config/db');

async function cleanup(publicId) {
  if (!publicId) return;
  const rows = await query('SELECT id FROM conversations WHERE public_id = ?', [publicId]);
  if (!rows.length) return;
  const id = rows[0].id;
  await query('DELETE o FROM notification_outbox o JOIN notifications n ON n.id = o.notification_id WHERE n.kind = ? AND n.data_json LIKE ?', ['message', `%${publicId}%`]);
  await query('DELETE FROM notifications WHERE kind = ? AND data_json LIKE ?', ['message', `%${publicId}%`]);
  await query('DELETE FROM messages WHERE conversation_id = ?', [id]);
  await query('DELETE FROM conversation_participants WHERE conversation_id = ?', [id]);
  await query('DELETE FROM conversations WHERE id = ?', [id]);
}

async function main() {
  const [buyer] = await query('SELECT u.id, pr.display_name FROM users u JOIN user_profiles pr ON pr.user_id = u.id WHERE u.id = 27');
  const [seller] = await query(`SELECT u.id, u.public_id, pr.display_name FROM organization_members m JOIN users u ON u.id = m.user_id LEFT JOIN user_profiles pr ON pr.user_id = u.id WHERE m.status = 'active' LIMIT 1`);
  const [listing] = await query(`SELECT public_id FROM animal_listings WHERE status = 'published' LIMIT 1`);
  const [product] = await query(`SELECT slug FROM products WHERE status = 'published' AND is_sample = 0 LIMIT 1`);
  const stranger = { id: 999999 };
  const ordersBefore = await query("SELECT public_id, status FROM orders WHERE public_id IN ('b5e1c0fd-f97d-4263-a3ec-1128c5f73836','0df10f07-79a3-4353-b1b1-61b91f34e979')");
  let listingChat;
  let productChat;
  let legacyChat;
  try {
    listingChat = await chat.openConversation(buyer, { contextType: 'listing', contextId: listing.public_id, body: 'Is this animal still available?' });
    const again = await chat.openConversation(buyer, { contextType: 'listing', contextId: listing.public_id, body: 'I can visit before paying.' });
    assert.equal(again.id, listingChat.id);
    const seen = await chat.listMessages(seller, listingChat.id);
    assert.equal(seen.length, 2);
    assert.equal(seen[1].body, 'I can visit before paying.');
    await assert.rejects(() => chat.listMessages(stranger, listingChat.id), (error) => error.status === 404);
    const reply = await chat.sendMessage(seller, listingChat.id, 'Yes. Payment is separate from this message.');
    assert.equal(reply.sent, true);
    const thread = await chat.listMessages(buyer, listingChat.id);
    assert.equal(thread.length, 3);
    assert.equal(thread[2].mine, false);
    const inbox = await chat.listConversations(buyer);
    assert.ok(inbox.some((row) => row.id === listingChat.id && row.party));
    productChat = await chat.openConversation(buyer, { contextType: 'product', contextId: product.slug, body: 'Does this suit a young bird?' });
    assert.notEqual(productChat.id, listingChat.id);
    legacyChat = await chat.openConversation(buyer, { participantUserId: seller.public_id, subject: 'Birch', body: 'I can collect Birch on Saturday.' });
    const legacy = await chat.listMessages(seller, legacyChat.id);
    assert.equal(legacy.length, 1);
    await assert.rejects(() => chat.openConversation(buyer, { contextType: 'order', contextId: 'missing-order', body: 'Hello' }), (error) => error.status === 404);
    const ordersAfter = await query("SELECT public_id, status FROM orders WHERE public_id IN ('b5e1c0fd-f97d-4263-a3ec-1128c5f73836','0df10f07-79a3-4353-b1b1-61b91f34e979')");
    assert.equal(JSON.stringify(ordersBefore), JSON.stringify(ordersAfter));
    console.log('seller chat ok');
  } finally {
    await cleanup(listingChat && listingChat.id);
    await cleanup(productChat && productChat.id);
    await cleanup(legacyChat && legacyChat.id);
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
