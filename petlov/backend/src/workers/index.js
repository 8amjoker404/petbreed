const logger = require('../utils/logger');
const { query } = require('../config/db');
const { deliverOutboxBatch } = require('../services/notificationService');
const { expireStalePayments } = require('../services/paymentService');
const { dispatchCareReminders } = require('../services/animalCareService');
const { settleDueRefunds } = require('../services/refundWorkflow');

let stopping = false;

async function beat(name) {
  await query(
    `INSERT INTO worker_heartbeats (worker_name, beat_at) VALUES (?, CURRENT_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE beat_at = CURRENT_TIMESTAMP(3)`,
    [name],
  );
}

async function expireReservations() {
  const rows = await query(
    `SELECT r.id, r.listing_id FROM animal_reservations r
     WHERE r.status = 'active' AND r.expires_at < CURRENT_TIMESTAMP(3) LIMIT 50`,
  );
  for (const row of rows) {
    await query(`UPDATE animal_reservations SET status = 'expired', active_listing_id = NULL WHERE id = ? AND status = 'active'`, [row.id]);
    await query(`UPDATE animal_listings SET status = 'published' WHERE id = ? AND status = 'reserved'`, [row.listing_id]);
  }
  return rows.length;
}

async function step(name, work) {
  await beat(name);
  try {
    return await work();
  } catch (error) {
    logger.error('Worker step failed', { worker: name, error: error.message });
    return null;
  }
}

async function tick() {
  const sent = await step('notifications', () => deliverOutboxBatch(20));
  const expiredPayments = await step('payments', () => expireStalePayments());
  const expiredReservations = await step('maintenance', () => expireReservations());
  const careReminders = await step('care-reminders', () => dispatchCareReminders());
  let refundsCompleted = 0;
  try {
    refundsCompleted = await settleDueRefunds();
  } catch (error) {
    logger.error('Worker step failed', { worker: 'refund-completion', error: error.message });
  }
  logger.info('Worker tick complete', { sent, expiredPayments, expiredReservations, careReminders, refundsCompleted });
}

async function loop() {
  while (!stopping) {
    try {
      await tick();
    } catch (error) {
      logger.error('Worker tick failed', { error: error.message });
    }
    await new Promise((resolve) => setTimeout(resolve, 15000));
  }
}

process.on('SIGTERM', () => { stopping = true; });
process.on('SIGINT', () => { stopping = true; });

if (require.main === module) {
  loop();
}

module.exports = { tick, expireReservations };
