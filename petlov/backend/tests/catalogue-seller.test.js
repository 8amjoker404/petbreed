const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogueSeller, SELLERS_BY_CITY } = require('../src/services/catalogueSeller');

function uuid(n) {
  const hex = n.toString(16).padStart(32, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

test('the same listing keeps the same seller', () => {
  const first = catalogueSeller('8e882b1b-3757-4bed-8b9a-bd06eccdb717', 'Louisville');
  const second = catalogueSeller('8e882b1b-3757-4bed-8b9a-bd06eccdb717', 'Louisville');
  assert.deepEqual(second, first);
});

test('about one in five catalogue listings stay with Loving Hearts Pet', () => {
  let petlov = 0;
  const total = 5000;
  for (let i = 0; i < total; i += 1) {
    if (catalogueSeller(uuid(i), 'Portland').platform) petlov += 1;
  }
  const share = petlov / total;
  assert.ok(share > 0.17 && share < 0.23, `Loving Hearts Pet share was ${share}`);
});

test('other sellers use a short local name and stay in that city', () => {
  const seen = new Set();
  for (let i = 0; i < 400; i += 1) {
    const seller = catalogueSeller(uuid(i * 97 + 3), 'Austin');
    if (seller.platform) continue;
    assert.ok(SELLERS_BY_CITY.Austin.includes(seller.name));
    assert.equal(seller.name.split(' ').length, 2);
    seen.add(seller.name);
  }
  assert.ok(seen.size > 1);
});

test('seller names are unique and are not the brand', () => {
  const names = Object.values(SELLERS_BY_CITY).flat();
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((name) => name !== 'Loving Hearts Pet' && name !== 'Petlove'));
});
