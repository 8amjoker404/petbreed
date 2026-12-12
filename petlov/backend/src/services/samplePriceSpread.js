/**
 * Sample asking prices are not the market quotation. When one quotation
 * published a range and several listings share it, each listing gets a
 * distinct asking price inside that range. A quotation with one advertised
 * price is left unchanged.
 */

const STEPS = [100000, 50000, 25000, 10000, 5000, 2500, 1000, 500, 100, 50, 25, 10, 5, 1];

function pricesInNotes(notes, min, max) {
  if (!notes) return [];
  const found = [];
  const pattern = /(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{2}))?\s*USD/g;
  for (const match of notes.matchAll(pattern)) {
    const dollars = Number(match[1].replace(/,/g, ''));
    const cents = Number(match[2] || '00');
    const value = dollars * 100 + cents;
    if (value >= min && value <= max) found.push(value);
  }
  return found;
}

function buildGrid(min, max, step) {
  const points = new Set([min, max]);
  const start = Math.ceil(min / step) * step;
  for (let value = start; value <= max; value += step) points.add(value);
  return [...points].sort((left, right) => left - right);
}

function pickSpread(points, count, seeds) {
  if (points.length < count) return null;
  const available = new Set(points);
  const chosen = new Set([points[0], points[points.length - 1], ...seeds.filter((value) => available.has(value))]);
  if (chosen.size > count) {
    const preferred = [...chosen].sort((left, right) => left - right);
    return pickSpread(preferred, count, []);
  }
  const pool = points.filter((value) => !chosen.has(value));
  while (chosen.size < count && pool.length) {
    let bestIndex = 0;
    let bestGap = -1;
    pool.forEach((candidate, index) => {
      let gap = Infinity;
      for (const have of chosen) gap = Math.min(gap, Math.abs(have - candidate));
      if (gap > bestGap) {
        bestGap = gap;
        bestIndex = index;
      }
    });
    chosen.add(pool[bestIndex]);
    pool.splice(bestIndex, 1);
  }
  if (chosen.size !== count) return null;
  return [...chosen].sort((left, right) => left - right);
}

function quoteSupportsDistinctAsking(quote) {
  if (!quote || quote.unit !== 'animal') return false;
  const notes = quote.notes || '';
  if (/not a confirmed price|not applied as an asking|was not used as an asking|neither [\s\S]+ was used as an asking|was not copied|left unchanged|no single species price|not a per-head price|not a standard/i.test(notes)) {
    return false;
  }
  return true;
}

function choosePrices({ min, max, count, seeds = [], reserved = [] }) {
  const lo = Number(min);
  const hi = Number(max);
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || count < 2 || hi <= lo) return null;
  const blocked = new Set(reserved.map(Number));
  const seedValues = [...new Set(seeds.map(Number))].filter((value) => value >= lo && value <= hi && !blocked.has(value));
  let points = null;
  for (const step of STEPS) {
    const grid = [...new Set([...buildGrid(lo, hi, step), ...seedValues])]
      .filter((value) => !blocked.has(value))
      .sort((left, right) => left - right);
    if (grid.length >= count) {
      points = grid;
      break;
    }
  }
  if (!points) return null;
  const chosen = pickSpread(points, count, seedValues);
  if (!chosen || new Set(chosen).size !== count) return null;
  if (chosen.some((value) => value < lo || value > hi)) return null;
  return chosen;
}

async function applySamplePriceSpread(query) {
  const rows = await query(
    `SELECT l.id, l.price_minor, l.market_quote_id, a.species_id, a.breed_id,
            mq.price_min_minor, mq.price_max_minor, mq.unit, mq.notes
     FROM animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     JOIN market_quotations mq ON mq.id = l.market_quote_id
     WHERE l.catalogue_media_id IS NOT NULL AND l.status = 'published'
     ORDER BY l.id`,
  );
  const groups = new Map();
  for (const row of rows) groups.set(row.market_quote_id, [...(groups.get(row.market_quote_id) || []), row]);
  const reservedByAnimal = new Map();
  for (const group of groups.values()) {
    const min = group[0].price_min_minor == null ? null : Number(group[0].price_min_minor);
    const max = group[0].price_max_minor == null ? null : Number(group[0].price_max_minor);
    if (min == null || max == null || max <= min) {
      for (const row of group) {
        const key = `${row.species_id}:${row.breed_id || ''}`;
        const reserved = reservedByAnimal.get(key) || [];
        reserved.push(Number(row.price_minor));
        reservedByAnimal.set(key, reserved);
      }
    }
  }
  let updated = 0;
  let groupsSpread = 0;
  for (const group of groups.values()) {
    const min = group[0].price_min_minor == null ? null : Number(group[0].price_min_minor);
    const max = group[0].price_max_minor == null ? null : Number(group[0].price_max_minor);
    if (!quoteSupportsDistinctAsking(group[0])) continue;
    if (min == null || max == null || max <= min || group.length < 2) continue;
    const key = `${group[0].species_id}:${group[0].breed_id || ''}`;
    const prices = choosePrices({
      min,
      max,
      count: group.length,
      seeds: pricesInNotes(group[0].notes, min, max),
      reserved: reservedByAnimal.get(key) || [],
    });
    if (!prices) continue;
    groupsSpread += 1;
    for (let index = 0; index < group.length; index += 1) {
      const next = String(prices[index]);
      if (String(group[index].price_minor) === next) continue;
      await query('UPDATE animal_listings SET price_minor = ? WHERE id = ? AND catalogue_media_id IS NOT NULL', [next, group[index].id]);
      updated += 1;
    }
  }
  return { updated, groupsSpread };
}

module.exports = { choosePrices, pricesInNotes, quoteSupportsDistinctAsking, applySamplePriceSpread };
