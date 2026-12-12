const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { audit } = require('./auditService');

async function feeBps(run, country) {
  let [rate] = await run('SELECT fee_bps FROM regional_checkout_fees WHERE country_code = ?', [country]);
  if (!rate) {
    await run(
      `INSERT IGNORE INTO regional_checkout_fees (country_code, fee_bps, source)
       SELECT code, 300 + MOD(CRC32(code), 501), 'automatic' FROM countries WHERE code = ?`,
      [country],
    );
    [rate] = await run('SELECT fee_bps FROM regional_checkout_fees WHERE country_code = ?', [country]);
  }
  if (!rate) throw new AppError(400, 'invalid_country', 'Choose a delivery country.');
  return Number(rate.fee_bps);
}

function assertBps(value) {
  const bps = Number(value);
  if (!Number.isInteger(bps) || bps < 300 || bps > 800) {
    throw new AppError(400, 'invalid_regional_fee', 'Regional checkout fee must be between 3.00% and 8.00%.');
  }
  return bps;
}

async function list() {
  return query(
    `SELECT c.code, c.name, f.fee_bps AS feeBps, f.source
     FROM countries c
     JOIN regional_checkout_fees f ON f.country_code = c.code
     ORDER BY c.name`,
  );
}

async function save(actor, body, ip) {
  const country = String(body.country || '').trim().toUpperCase();
  const bps = assertBps(body.regionalFeeBps);
  if (!/^[A-Z]{2}$/.test(country)) throw new AppError(400, 'invalid_country', 'Choose a country.');
  return withTransaction(async (connection) => {
    const countries = await exec(connection, 'SELECT code FROM countries WHERE code = ? FOR UPDATE', [country]);
    if (!countries.length) throw new AppError(400, 'invalid_country', 'Choose a valid country.');
    const [before] = await exec(connection, 'SELECT fee_bps, source FROM regional_checkout_fees WHERE country_code = ? FOR UPDATE', [country]);
    await exec(
      connection,
      `INSERT INTO regional_checkout_fees (country_code, fee_bps, source) VALUES (?, ?, 'admin')
       ON DUPLICATE KEY UPDATE fee_bps = VALUES(fee_bps), source = 'admin'`,
      [country, bps],
    );
    await audit(connection, {
      actorUserId: actor.id,
      action: 'pricing.regional_checkout_fee',
      entityType: 'regional_checkout_fee',
      entityId: country,
      metadata: { before: before || null, after: bps },
      ip,
    });
    return { country, regionalFeeBps: bps };
  });
}

module.exports = { feeBps, list, save, assertBps };
