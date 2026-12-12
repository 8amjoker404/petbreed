process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'mysql://petlov:petlov_dev_password@127.0.0.1:3306/petlov_test';

const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const request = require('supertest');

let app;
let query;
let expireStalePayments;
let signWebhook;
let testInbox;

function api(method, url, { token, body } = {}) {
  const call = request(app)[method](url).set('x-petlov-client', 'web');
  if (token) call.set('authorization', `Bearer ${token}`);
  if (body !== undefined) call.send(body);
  return call;
}

function codeFor(email) {
  const mail = [...testInbox()].reverse().find((item) => item.to === email);
  assert.ok(mail, `no email for ${email}`);
  const match = mail.text.match(/Confirmation code:\s*(\d{6})/i) || mail.text.match(/code is (\d{6})/);
  assert.ok(match, mail.text);
  return match[1];
}

before(async () => {
  const Redis = require('ioredis');
  const redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6380', { maxRetriesPerRequest: 1 });
  const keys = await redis.keys('rl:*');
  if (keys.length) await redis.del(...keys);
  redis.disconnect();
  const root = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    password: 'petlov_root_dev',
    allowPublicKeyRetrieval: true,
  });
  await root.query('DROP DATABASE IF EXISTS petlov_test');
  await root.query('CREATE DATABASE petlov_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  await root.query("GRANT ALL PRIVILEGES ON petlov_test.* TO 'petlov'@'%'");
  await root.end();
  const { migrate } = require('../scripts/migrate');
  await migrate();
  const { seed } = require('../scripts/seed');
  await seed();
  app = require('../src/app').createApp();
  query = require('../src/config/db').query;
  expireStalePayments = require('../src/services/paymentService').expireStalePayments;
  signWebhook = require('../src/integrations/payments/sandboxProvider').signWebhook;
  testInbox = require('../src/services/mailer').testInbox;
});

async function register(email, name) {
  const response = await api('post', '/api/v1/auth/register', {
    body: { email, password: 'Careful-dog-19', displayName: name, countryCode: 'US' },
  });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const verified = await api('post', '/api/v1/auth/verify-email', { body: { email, code: codeFor(email) } });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  const login = await api('post', '/api/v1/auth/login', { body: { email, password: 'Careful-dog-19' } });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  return login.body;
}

test('platform acceptance', async () => {
  const buyer = await register('buyer@example.com', 'Amina Cole');
  const other = await register('other@example.com', 'Noah Berg');
  const seller = await register('seller@example.com', 'Helena Ortiz');
  const groomer = await register('groomer@example.com', 'Priya Shah');

  const adminLogin = await api('post', '/api/v1/auth/login', {
    body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  });
  assert.equal(adminLogin.status, 200, JSON.stringify(adminLogin.body));
  const admin = adminLogin.body.accessToken;

  const forbidden = await api('get', '/api/v1/admin/overview', { token: buyer.accessToken });
  assert.equal(forbidden.status, 403);

  const org = await api('post', '/api/v1/organizations', {
    token: seller.accessToken,
    body: { name: 'North Field Dogs', kind: 'breeder', countryCode: 'US', city: 'Portland', capabilities: ['animal_sales'] },
  });
  assert.equal(org.status, 201, JSON.stringify(org.body));

  const early = await api('post', '/api/v1/listings', {
    token: seller.accessToken,
    body: listingBody(org.body.id, 'Too Young', '2026-12-01'),
  });
  assert.equal(early.status, 400);
  assert.equal(early.body.error.code, 'underage_transfer');

  const banned = await api('post', '/api/v1/listings', {
    token: seller.accessToken,
    body: { ...listingBody(org.body.id, 'Not Allowed', '2024-01-01'), speciesSlug: 'primate' },
  });
  assert.equal(banned.status, 400);
  assert.equal(banned.body.error.code, 'species_prohibited');

  const draft = await api('post', '/api/v1/listings', {
    token: seller.accessToken,
    body: listingBody(org.body.id, 'Birch', '2024-06-01'),
  });
  assert.equal(draft.status, 201, JSON.stringify(draft.body));
  const unsent = await api('post', `/api/v1/listings/${draft.body.id}/submit`, { token: seller.accessToken });
  assert.equal(unsent.status, 400);
  assert.equal(unsent.body.error.code, 'photos_required');

  for (const kind of ['identity', 'business', 'address']) {
    const submitted = await api('post', `/api/v1/organizations/${org.body.id}/verification`, {
      token: seller.accessToken,
      body: { kind, notes: `${kind} documents are on file for review.` },
    });
    assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
    const reviewed = await api('post', `/api/v1/admin/verification/${submitted.body.id}`, {
      token: admin,
      body: { decision: 'approved', note: 'Checked' },
    });
    assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));
  }

  const listingId = await publishListing(seller.accessToken, admin, org.body.id, 'Birch', '2024-06-01');
  const hidden = await api('get', '/api/v1/listings');
  assert.ok(hidden.body.some((item) => item.id === listingId));

  const badCare = await api('post', '/api/v1/care/packages', {
    token: buyer.accessToken,
    body: { listingId, items: [] },
  });
  assert.equal(badCare.status, 201);
  assert.ok(badCare.body.id);

  const preview = await api('post', '/api/v1/care/preview', { token: buyer.accessToken, body: { listingId } });
  assert.equal(preview.status, 200);
  assert.ok(preview.body.groups.essential.length >= 3);
  const incompatible = await api('post', '/api/v1/care/packages', {
    token: buyer.accessToken,
    body: {
      listingId,
      items: preview.body.groups.essential.map((item) => ({ code: item.code, decision: 'purchase', sku: 'missing-sku' })),
    },
  });
  assert.equal(incompatible.status, 400);
  assert.equal(incompatible.body.error.code, 'incompatible_product');

  const ready = await api('post', '/api/v1/care/packages', {
    token: buyer.accessToken,
    body: {
      listingId,
      items: preview.body.groups.essential.map((item) => ({
        code: item.code,
        decision: 'already_owned',
        evidenceNote: 'I already keep suitable equipment at home and can show it at handover.',
      })),
    },
  });
  assert.equal(ready.status, 201, JSON.stringify(ready.body));

  const [first, second] = await Promise.all([
    api('post', `/api/v1/listings/${listingId}/reserve`, { token: buyer.accessToken }),
    api('post', `/api/v1/listings/${listingId}/reserve`, { token: other.accessToken }),
  ]);
  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const order = await api('post', '/api/v1/checkout', {
    token: buyer.accessToken,
    body: {
      listingId,
      carePackageId: ready.body.id,
      methodCode: 'crypto',
      assetCode: 'BTC',
      networkCode: 'bitcoin',
    },
  });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  assert.ok(order.body.payment.quote.cryptoAmount);
  assert.equal(order.body.platformFee, '0');

  const card = await api('get', '/api/v1/payments/methods?country=US&currency=USD&category=animal');
  const cardMethod = card.body.find((item) => item.code === 'card');
  assert.equal(cardMethod.message, 'Currently unavailable in your region.');
  const blocked = await api('get', '/api/v1/payments/methods?country=AQ&currency=USD&category=animal');
  assert.equal(blocked.body.find((item) => item.code === 'card').message, 'Not available in your region.');

  const paid = await postWebhook({
    id: 'evt-exact',
    intentId: order.body.payment.id,
    cryptoAmount: order.body.payment.quote.cryptoAmount,
    confirmations: 1,
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.status, 'confirmed');
  const again = await postWebhook({
    id: 'evt-exact',
    intentId: order.body.payment.id,
    cryptoAmount: order.body.payment.quote.cryptoAmount,
    confirmations: 1,
  });
  assert.equal(again.body.duplicate, true);
  const badSig = await request(app)
    .post('/api/v1/payments/webhooks/sandbox')
    .set('x-petlov-signature', 'nope')
    .set('content-type', 'application/json')
    .send('{"id":"x"}');
  assert.equal(badSig.status, 401);

  const beforeHandover = await api('get', '/api/v1/me/animals', { token: buyer.accessToken });
  assert.equal(beforeHandover.body.find((item) => item.name === 'Birch'), undefined);
  const sellerHand = await api('post', `/api/v1/orders/${order.body.orderId}/handover`, { token: seller.accessToken });
  assert.equal(sellerHand.body.status, 'awaiting_handover');
  const buyerHand = await api('post', `/api/v1/orders/${order.body.orderId}/handover`, { token: buyer.accessToken });
  assert.equal(buyerHand.body.status, 'completed');
  const after = await api('get', '/api/v1/me/animals', { token: buyer.accessToken });
  assert.ok(after.body.some((item) => item.name === 'Birch'));
  const leaked = await api('get', `/api/v1/orders/${order.body.orderId}`, { token: other.accessToken });
  assert.equal(leaked.status, 404);

  const balance = await api('get', '/api/v1/admin/ledger/balance', { token: admin });
  assert.equal(balance.status, 200);
  for (const row of balance.body) assert.equal(String(row.debits), String(row.credits));

  const reauth = await api('post', '/api/v1/auth/reauthenticate', { token: admin, body: { password: process.env.ADMIN_PASSWORD } });
  assert.equal(reauth.status, 200);
  const refund = await api('post', '/api/v1/admin/refunds', {
    token: admin,
    body: { intentId: order.body.payment.id, amountMinor: order.body.total, reason: 'Welfare cancellation after review' },
  });
  assert.equal(refund.status, 201, JSON.stringify(refund.body));
  const balanced = await api('get', '/api/v1/admin/ledger/balance', { token: admin });
  for (const row of balanced.body) assert.equal(String(row.debits), String(row.credits));

  const underId = await publishListing(seller.accessToken, admin, org.body.id, 'Cedar', '2024-04-01');
  const underOrder = await buyAnimal(buyer.accessToken, underId);
  const under = await postWebhook({
    id: 'evt-under',
    intentId: underOrder.payment.id,
    cryptoAmount: '0.00000001',
    confirmations: 1,
  });
  assert.equal(under.body.status, 'underpaid');
  const underView = await api('get', `/api/v1/orders/${underOrder.orderId}`, { token: buyer.accessToken });
  assert.equal(underView.body.status, 'pending_payment');

  const overId = await publishListing(seller.accessToken, admin, org.body.id, 'Maple', '2024-03-01');
  const overOrder = await buyAnimal(buyer.accessToken, overId);
  const over = await postWebhook({
    id: 'evt-over',
    intentId: overOrder.payment.id,
    cryptoAmount: '9.00000000',
    confirmations: 1,
  });
  assert.equal(over.body.status, 'overpaid');
  const overView = await api('get', `/api/v1/orders/${overOrder.orderId}`, { token: buyer.accessToken });
  assert.equal(overView.body.status, 'payment_review');

  const expireId = await publishListing(seller.accessToken, admin, org.body.id, 'Pine', '2024-02-01');
  const expireOrder = await buyAnimal(buyer.accessToken, expireId);
  await query(`UPDATE payment_intents SET expires_at = DATE_SUB(CURRENT_TIMESTAMP(3), INTERVAL 5 MINUTE), status = 'pending' WHERE public_id = ?`, [expireOrder.payment.id]);
  const expiredCount = await expireStalePayments();
  assert.ok(expiredCount >= 1);
  const expiredView = await api('get', `/api/v1/orders/${expireOrder.orderId}`, { token: buyer.accessToken });
  assert.equal(expiredView.body.status, 'cancelled');

  const adoptionId = await publishListing(seller.accessToken, admin, org.body.id, 'Reed', '2024-01-15', 'adoption');
  const application = await api('post', `/api/v1/listings/${adoptionId}/adoption-applications`, {
    token: buyer.accessToken,
    body: { questionnaire: { home: 'Secure garden', experience: 'I have kept dogs before.' } },
  });
  assert.equal(application.status, 201, JSON.stringify(application.body));
  const notInstant = await api('post', '/api/v1/checkout', {
    token: buyer.accessToken,
    body: { listingId: adoptionId, methodCode: 'crypto', assetCode: 'BTC', networkCode: 'bitcoin' },
  });
  assert.equal(notInstant.status, 409);

  const shop = await api('post', '/api/v1/organizations', {
    token: groomer.accessToken,
    body: { name: 'Quiet Clip', kind: 'grooming', countryCode: 'US', city: 'Seattle', capabilities: ['grooming'] },
  });
  for (const kind of ['identity', 'business', 'address']) {
    const submitted = await api('post', `/api/v1/organizations/${shop.body.id}/verification`, {
      token: groomer.accessToken,
      body: { kind, notes: kind },
    });
    await api('post', `/api/v1/admin/verification/${submitted.body.id}`, { token: admin, body: { decision: 'approved' } });
  }
  const offering = await api('post', '/api/v1/services', {
    token: groomer.accessToken,
    body: { organizationId: shop.body.id, capability: 'grooming', title: 'Coat care', description: 'A calm grooming visit.', priceMinor: '8000', durationMinutes: 60, city: 'Seattle' },
  });
  assert.equal(offering.status, 201, JSON.stringify(offering.body));
  const when = new Date(Date.now() + 86400000).toISOString();
  const booked = await api('post', `/api/v1/services/${offering.body.id}/book`, { token: buyer.accessToken, body: { startsAt: when } });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const clash = await api('post', `/api/v1/services/${offering.body.id}/book`, { token: other.accessToken, body: { startsAt: when } });
  assert.equal(clash.status, 409);

  const conversation = await api('post', '/api/v1/conversations', {
    token: buyer.accessToken,
    body: { participantUserId: seller.user.id, subject: 'Birch', body: 'I can collect Birch on Saturday.' },
  });
  assert.equal(conversation.status, 201, JSON.stringify(conversation.body));
  const seen = await api('get', `/api/v1/conversations/${conversation.body.id}/messages`, { token: seller.accessToken });
  assert.equal(seen.status, 200);
  assert.equal(seen.body.length, 1);
  const isolated = await api('get', `/api/v1/conversations/${conversation.body.id}/messages`, { token: other.accessToken });
  assert.equal(isolated.status, 404);

  const { tick } = require('../src/workers/index');
  await tick();
  const inbox = testInbox();
  assert.ok(inbox.some((mail) => mail.subject === 'Payment confirmed'));

  const pineSearch = await api('get', '/api/v1/search?q=Pine');
  assert.ok(pineSearch.body.animals.some((item) => item.title.includes('Pine')));
  const pineProfile = await api('get', `/api/v1/listings/${expireId}`);
  assert.equal(pineProfile.status, 200);
  assert.equal(pineProfile.body.animal.name, 'Pine');
  assert.equal(JSON.stringify(pineProfile.body).includes('wikipedia.org'), false);
  const filtered = await api('get', '/api/v1/listings?species=dog&sex=female&city=Portland');
  assert.ok(filtered.body.some((item) => item.id === expireId));

  const stranger = await register('stranger-seller@example.com', 'Imani Cole');
  const stolen = await api('patch', `/api/v1/listings/${adoptionId}`, {
    token: stranger.accessToken,
    body: { title: 'Not their animal' },
  });
  assert.equal(stolen.status, 403);

  const paused = await api('post', `/api/v1/listings/${adoptionId}/pause`, { token: seller.accessToken });
  assert.equal(paused.status, 200, JSON.stringify(paused.body));
  assert.equal(paused.body.status, 'paused');
  assert.equal((await api('get', `/api/v1/listings/${adoptionId}`)).status, 404);
  const resumed = await api('post', `/api/v1/listings/${adoptionId}/resume`, { token: seller.accessToken });
  assert.equal(resumed.body.status, 'published');
  const withdrawn = await api('post', `/api/v1/listings/${expireId}/withdraw`, { token: seller.accessToken });
  assert.equal(withdrawn.body.status, 'withdrawn');
  const buyWithdrawn = await api('post', `/api/v1/listings/${expireId}/reserve`, { token: buyer.accessToken });
  assert.notEqual(buyWithdrawn.status, 201);

  const sales = await api('get', '/api/v1/me/sales', { token: seller.accessToken });
  assert.equal(sales.status, 200, JSON.stringify(sales.body));
  assert.ok(sales.body.some((item) => item.id === order.body.orderId && item.paymentStatus === 'refunded' && item.fulfilmentStatus === 'refunded'));
  const unpaidComplete = await api('post', `/api/v1/orders/${underOrder.orderId}/fulfilment`, {
    token: seller.accessToken,
    body: { action: 'complete' },
  });
  assert.equal(unpaidComplete.status, 409);
  const buyerOrders = await api('get', '/api/v1/me/orders', { token: buyer.accessToken });
  assert.ok(buyerOrders.body.some((item) => item.id === order.body.orderId && item.paymentStatus === 'refunded'));
  const secondBuy = await api('post', `/api/v1/listings/${listingId}/reserve`, { token: other.accessToken });
  assert.equal(secondBuy.status, 409);

  const draftReject = await api('post', '/api/v1/listings', {
    token: seller.accessToken,
    body: listingBody(org.body.id, 'Rowan', '2024-05-01'),
  });
  assert.equal(draftReject.status, 201, JSON.stringify(draftReject.body));
  for (let index = 0; index < 1; index += 1) {
    const uploaded = await request(app).post(`/api/v1/listings/${draftReject.body.id}/media`)
      .set('x-petlov-client', 'web')
      .set('authorization', `Bearer ${seller.accessToken}`)
      .attach('file', Buffer.from([0xff, 0xd8, 0xff, 0xdb, index]), { filename: `rowan-${index}.jpg`, contentType: 'image/jpeg' });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
  }
  assert.equal((await api('post', `/api/v1/listings/${draftReject.body.id}/submit`, { token: seller.accessToken })).status, 200);
  const rejected = await api('post', `/api/v1/admin/listings/${draftReject.body.id}/reject`, {
    token: admin,
    body: { note: 'The photographs do not show this animal clearly.' },
  });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  const mine = await api('get', '/api/v1/me/listings', { token: seller.accessToken });
  assert.ok(mine.body.some((item) => item.id === draftReject.body.id && String(item.moderationNote).includes('photographs')));
  const revised = await api('patch', `/api/v1/listings/${draftReject.body.id}`, {
    token: seller.accessToken,
    body: { summary: 'Clearer photographs of Rowan will be added before the next review.' },
  });
  assert.equal(revised.status, 200, JSON.stringify(revised.body));
  assert.equal(revised.body.status, 'draft');

  const catalogue = await api('get', '/api/v1/catalogue/media');
  assert.equal(catalogue.status, 200);
  assert.equal(JSON.stringify(catalogue.body).includes('wikipedia.org'), false);
  const overlap = await query('SELECT c.storage_key FROM catalogue_media c JOIN animal_listing_media m ON m.storage_key = c.storage_key');
  assert.equal(overlap.length, 0);

  const sorted = await api('get', '/api/v1/listings?sort=price_asc&species=dog&intendedUse=companion');
  assert.equal(sorted.status, 200);
  const suggestions = await api('get', '/api/v1/listings/suggest?q=La');
  assert.equal(suggestions.status, 200);
  assert.ok(Array.isArray(suggestions.body));
  const blankQuote = await api('post', '/api/v1/admin/market-quotations', {
    token: admin,
    body: { speciesSlug: 'dog', countryCode: 'US', currency: 'USD', unit: 'animal', price: '10.00' },
  });
  assert.equal(blankQuote.status, 400);
  assert.equal(blankQuote.body.error.code, 'source_required');
  const quotes = await api('get', '/api/v1/market-quotations?species=dog&country=US');
  assert.equal(quotes.status, 200);
  assert.equal(quotes.body.length, 0);
  const removable = await api('post', '/api/v1/listings', {
    token: seller.accessToken,
    body: { ...listingBody(org.body.id, 'Wren', '2024-04-01'), intendedUse: 'working', quantity: 1 },
  });
  assert.equal(removable.status, 201, JSON.stringify(removable.body));
  assert.equal(removable.body.intendedUse, 'working');
  const strangerDelete = await api('delete', `/api/v1/listings/${removable.body.id}`, { token: other.accessToken });
  assert.equal(strangerDelete.status, 403);
  const removed = await api('delete', `/api/v1/listings/${removable.body.id}`, { token: seller.accessToken });
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(removed.body.deleted, true);

  const suspend = await api('post', `/api/v1/admin/users/${seller.user.id}/suspend`, { token: admin });
  assert.equal(suspend.status, 200, JSON.stringify(suspend.body));
  const blockedLogin = await api('post', '/api/v1/auth/login', { body: { email: 'seller@example.com', password: 'Careful-dog-19' } });
  assert.equal(blockedLogin.status, 403);

  const species = await api('get', '/api/v1/taxonomy/species');
  assert.equal(species.body.some((item) => item.slug === 'primate'), false);
  assert.ok(species.body.some((item) => item.slug === 'horse'));
  const search = await api('get', '/api/v1/search?q=horse');
  assert.ok(search.body.species.some((item) => item.slug === 'horse'));
});

function listingBody(organizationId, name, dateOfBirth, purpose = 'sale') {
  return {
    organizationId,
    purpose,
    speciesSlug: 'dog',
    breedSlug: 'labrador-retriever',
    name,
    sex: 'female',
    dateOfBirth,
    title: `${name}, a young Labrador`,
    summary: `${name} is being offered to a prepared home.`,
    description: `${name} has lived with a family and needs a home that can continue daily walks and training.`,
    price: purpose === 'sale' ? '1500.00' : undefined,
    adoptionFee: purpose === 'adoption' ? '150.00' : undefined,
    currency: 'USD',
    countryCode: 'US',
    city: 'Portland',
    healthSummary: 'Examined by the family veterinarian. Records will be shown at handover.',
  };
}

async function publishListing(token, admin, organizationId, name, dateOfBirth, purpose) {
  const created = await api('post', '/api/v1/listings', { token, body: listingBody(organizationId, name, dateOfBirth, purpose) });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  // Test fixtures use tiny JPEG-signature payloads; real listings require genuine seller photographs.
  for (let index = 0; index < 1; index += 1) {
    const photo = request(app).post(`/api/v1/listings/${created.body.id}/media`)
      .set('x-petlov-client', 'web')
      .set('authorization', `Bearer ${token}`)
      .attach('file', Buffer.from([0xff, 0xd8, 0xff, 0xdb, index]), { filename: `animal-${index + 1}.jpg`, contentType: 'image/jpeg' });
    const uploaded = await photo;
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
  }
  const submitted = await api('post', `/api/v1/listings/${created.body.id}/submit`, { token });
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  const approved = await api('post', `/api/v1/admin/listings/${created.body.id}/approve`, { token: admin, body: { note: 'Records are consistent.' } });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const published = await api('post', `/api/v1/listings/${created.body.id}/publish`, { token });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  return created.body.id;
}

async function buyAnimal(token, listingId) {
  const preview = await api('post', '/api/v1/care/preview', { token, body: { listingId } });
  const ready = await api('post', '/api/v1/care/packages', {
    token,
    body: {
      listingId,
      items: preview.body.groups.essential.map((item) => ({
        code: item.code,
        decision: 'already_owned',
        evidenceNote: 'Equipment is already at the home and will be shown at collection.',
      })),
    },
  });
  assert.equal(ready.status, 201, JSON.stringify(ready.body));
  const reserved = await api('post', `/api/v1/listings/${listingId}/reserve`, { token });
  assert.equal(reserved.status, 201, JSON.stringify(reserved.body));
  const order = await api('post', '/api/v1/checkout', {
    token,
    body: { listingId, carePackageId: ready.body.id, methodCode: 'crypto', assetCode: 'BTC', networkCode: 'bitcoin' },
  });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  return order.body;
}

function postWebhook(payload) {
  const signed = signWebhook(payload);
  return request(app)
    .post('/api/v1/payments/webhooks/sandbox')
    .set('x-petlov-signature', signed.signature)
    .set('content-type', 'application/json')
    .send(signed.raw.toString('utf8'));
}
