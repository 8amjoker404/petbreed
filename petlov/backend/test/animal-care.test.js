const test = require('node:test');
const assert = require('node:assert/strict');
const care = require('../src/services/animalCareService');

test('small weights stay precise and schedules follow the chosen days', () => {
  assert.equal(care.toMilligrams('2.5', 'g'), 2500);
  assert.equal(care.toMilligrams('0.4', 'g'), 400);
  assert.equal(care.formatWeight(400), '400 mg');
  assert.equal(care.formatWeight(2500), '2.5 g');
  const weekly = { start_on: '2026-12-07', end_on: null, recurrence: 'weekly', weekdays: '1', status: 'active' };
  assert.equal(care.occursOn(weekly, '2026-12-07'), true);
  assert.equal(care.occursOn(weekly, '2026-12-08'), false);
  const custom = { start_on: '2026-12-01', end_on: null, recurrence: 'custom', interval_days: 3, status: 'active' };
  assert.equal(care.occursOn(custom, '2026-12-04'), true);
  assert.equal(care.occursOn(custom, '2026-12-05'), false);
  const parrot = care.suggestionsFor('african-grey-parrot', 'African grey parrot').map((item) => item.category);
  assert.ok(parrot.includes('feeding'));
  assert.equal(parrot.includes('exercise'), false);
  const tokyo = care.zonedNow('Asia/Tokyo');
  const london = care.zonedNow('Europe/London');
  assert.match(tokyo.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(typeof london.minutes, 'number');
});
