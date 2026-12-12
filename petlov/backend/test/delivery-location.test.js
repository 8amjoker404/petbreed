const test = require('node:test');
const assert = require('node:assert/strict');
const { query, exec, pool, withTransaction } = require('../src/config/db');
const { deliveryPricing } = require('../src/services/deliveryPricing');
const { distanceKm } = require('../src/services/parcelDistance');

const lines = [
  { unitPrice: 1800, quantity: 2, shippingRequired: 1, categoryId: null, weightGrams: 900 },
  { unitPrice: 6400, quantity: 2, shippingRequired: 1, categoryId: null, weightGrams: 4500 },
  { unitPrice: 4500, quantity: 2, shippingRequired: 1, categoryId: null, weightGrams: 2500 },
];

function address(country) {
  return { countryCode: country, city: 'Warri', region: country, line1: 'Hospital road', recipient: 'Stanley', postalCode: '94107' };
}

test('delivery is the parcel weight plus the distance from Portland', async () => {
  const ae = await deliveryPricing(query, lines, 'AE', 'USD', address('AE'));
  const so = await deliveryPricing(query, lines, 'SO', 'USD', address('SO'));
  const [origin] = await query('SELECT latitude, longitude FROM warehouses WHERE latitude IS NOT NULL ORDER BY id LIMIT 1');
  const places = await query("SELECT code, latitude, longitude FROM countries WHERE code IN ('AE','SO')");
  const at = Object.fromEntries(places.map((row) => [row.code, row]));
  const grams = 900n * 2n + 4500n * 2n + 2500n * 2n;
  const aeKm = distanceKm(origin.latitude, origin.longitude, at.AE.latitude, at.AE.longitude);
  const [group] = await query('SELECT price_group FROM country_postal_groups WHERE country_code = ?', ['AE']);
  const [rate] = await query('SELECT amount_minor FROM postal_rates WHERE service = ? AND price_group = ? AND max_grams >= ? ORDER BY max_grams LIMIT 1', ['priority-mail-international', group.price_group, grams.toString()]);
  const [share] = await query('SELECT share_bps FROM parcel_tariff WHERE id = 1');
  const expected = (BigInt(rate.amount_minor) * BigInt(share.share_bps)) / 10000n;
  assert.equal(ae.shipping, expected.toString());
  assert.ok(BigInt(ae.shipping) < BigInt(rate.amount_minor));
  assert.notEqual(ae.shipping, so.shipping);
  assert.equal(ae.weightGrams, grams.toString());
  assert.equal(ae.distanceKm, aeKm);
  const heavier = lines.map((line) => ({ ...line, weightGrams: line.weightGrams + 800 }));
  const heavy = await deliveryPricing(query, heavier, 'AE', 'USD', address('AE'));
  assert.ok(BigInt(heavy.shipping) > BigInt(ae.shipping));
  const [flat] = await query("SELECT amount_minor FROM shipping_rates WHERE country_code='AE' AND currency_code='USD' AND category_id IS NULL");
  assert.notEqual(ae.shipping, String(flat.amount_minor));
});

test('delivery follows the country and the service fee does not', async () => {
  const ae = await deliveryPricing(query, lines, 'AE', 'USD', address('AE'));
  const so = await deliveryPricing(query, lines, 'SO', 'USD', address('SO'));
  assert.notEqual(ae.shipping, so.shipping);
  assert.equal(ae.serviceFee, so.serviceFee);
  assert.equal(ae.serviceFeeBps, so.serviceFeeBps);
  const again = await deliveryPricing(query, lines, 'SO', 'USD', address('SO'));
  assert.equal(again.shipping, so.shipping);
  assert.equal(again.serviceFee, so.serviceFee);
  const [platform] = await query('SELECT fee_bps FROM platform_service_fee WHERE id = 1');
  assert.equal(ae.serviceFeeBps, Number(platform.fee_bps));
});

test('quoting a different country does not rewrite a placed order service fee', async () => {
  const [order] = await query('SELECT id, buyer_service_fee_minor, buyer_service_fee_bps FROM orders ORDER BY id DESC LIMIT 1');
  assert.ok(order);
  const [before] = await query('SELECT fee_bps FROM platform_service_fee WHERE id = 1');
  await assert.rejects(withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    await run('UPDATE platform_service_fee SET fee_bps = 640 WHERE id = 1');
    const quoted = await deliveryPricing(run, lines, 'SO', 'USD', address('SO'));
    assert.equal(quoted.serviceFeeBps, 640);
    const [still] = await run('SELECT buyer_service_fee_minor, buyer_service_fee_bps FROM orders WHERE id = ?', [order.id]);
    assert.equal(String(still.buyer_service_fee_minor), String(order.buyer_service_fee_minor));
    assert.equal(Number(still.buyer_service_fee_bps), Number(order.buyer_service_fee_bps));
    throw new Error('rollback');
  }), /rollback/);
  const [after] = await query('SELECT fee_bps FROM platform_service_fee WHERE id = 1');
  assert.equal(Number(after.fee_bps), Number(before.fee_bps));
  const [stored] = await query('SELECT buyer_service_fee_minor, buyer_service_fee_bps FROM orders WHERE id = ?', [order.id]);
  assert.equal(String(stored.buyer_service_fee_minor), String(order.buyer_service_fee_minor));
  assert.equal(Number(stored.buyer_service_fee_bps), Number(order.buyer_service_fee_bps));
});

test.after(async () => {
  await pool.end();
});
