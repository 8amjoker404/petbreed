const { test } = require('node:test');
const assert = require('node:assert/strict');
const { choosePrices, pricesInNotes, quoteSupportsDistinctAsking } = require('../src/services/samplePriceSpread');

test('a published range gives each listing a distinct asking price inside it', () => {
  const notes = 'Kittens listed the same day: Umka and Lumi at 2900 USD, Beckham at 3000 USD, Lily at 3100 USD.';
  const seeds = pricesInNotes(notes, 290000, 310000);
  const prices = choosePrices({ min: 290000, max: 310000, count: 8, seeds });
  assert.equal(prices.length, 8);
  assert.equal(new Set(prices).size, 8);
  assert.equal(prices[0], 290000);
  assert.equal(prices.at(-1), 310000);
  assert.ok(prices.includes(300000));
  assert.ok(prices.every((price) => price >= 290000 && price <= 310000));
});

test('one advertised price is not turned into a made-up range', () => {
  assert.equal(choosePrices({ min: 2199, max: 2199, count: 4 }), null);
  assert.equal(choosePrices({ min: null, max: null, count: 4 }), null);
});

test('a hundredweight quotation is not copied onto animal asking prices', () => {
  assert.equal(quoteSupportsDistinctAsking({
    unit: 'hundredweight',
    notes: 'This is not a per-head price and was not used as an asking price.',
  }), false);
  assert.equal(quoteSupportsDistinctAsking({
    unit: 'animal',
    notes: 'Kittens listed the same day at 2900 USD and 3100 USD.',
  }), true);
});

test('spread prices avoid an asking price already used by another age band', () => {
  const prices = choosePrices({ min: 250000, max: 350000, count: 4, reserved: [300000] });
  assert.equal(prices.includes(300000), false);
  assert.equal(new Set(prices).size, 4);
});
