const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { audit } = require('./auditService');

async function serviceFeeBps(run) {
  let [row] = await run('SELECT fee_bps FROM platform_service_fee WHERE id = 1');
  if (!row) {
    await run("INSERT IGNORE INTO platform_service_fee (id, fee_bps, source) VALUES (1, 500, 'automatic')");
    [row] = await run('SELECT fee_bps FROM platform_service_fee WHERE id = 1');
  }
  if (!row) throw new AppError(503, 'service_fee_unavailable', 'The service fee is not available.');
  return Number(row.fee_bps);
}

function assertBps(value) {
  const bps = Number(value);
  if (!Number.isInteger(bps) || bps < 300 || bps > 800) {
    throw new AppError(400, 'invalid_service_fee', 'Service fee must be between 3.00% and 8.00%.');
  }
  return bps;
}

async function current() {
  const feeBps = await serviceFeeBps(query);
  const [row] = await query('SELECT source FROM platform_service_fee WHERE id = 1');
  return { feeBps, source: row.source };
}

async function save(actor, body, ip) {
  const bps = assertBps(body.serviceFeeBps);
  return withTransaction(async (connection) => {
    const [before] = await exec(connection, 'SELECT fee_bps, source FROM platform_service_fee WHERE id = 1 FOR UPDATE');
    await exec(
      connection,
      "INSERT INTO platform_service_fee (id, fee_bps, source) VALUES (1, ?, 'admin') ON DUPLICATE KEY UPDATE fee_bps = VALUES(fee_bps), source = 'admin'",
      [bps],
    );
    await audit(connection, {
      actorUserId: actor.id,
      action: 'pricing.platform_service_fee',
      entityType: 'platform_service_fee',
      entityId: '1',
      metadata: { before: before || null, after: bps },
      ip,
    });
    return { feeBps: bps, source: 'admin' };
  });
}

module.exports = { serviceFeeBps, current, save };
