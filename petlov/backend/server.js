const { env } = require('./src/config/env');
const { createApp } = require('./src/app');
const logger = require('./src/utils/logger');
const { pool } = require('./src/config/db');

const { startPaymentMonitor } = require('./src/services/paymentMonitor');
const { dispatchCareReminders } = require('./src/services/animalCareService');
const { settleDueRefunds } = require('./src/services/refundWorkflow');
const {dispatchCommerceReminders}=require('./src/services/commerceReminders');
const {deliverOutboxBatch}=require('./src/services/notificationService');
const {trackTask}=require('./src/services/serviceStatus');
const {query}=require('./src/config/db');
async function beatWorker(name){
  await query(`INSERT INTO worker_heartbeats (worker_name, beat_at) VALUES (?, CURRENT_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE beat_at = CURRENT_TIMESTAMP(3)`,[name]);
}
const careTick=trackTask('care-reminders-api',30000,async()=>{await beatWorker('care-reminders');await dispatchCareReminders()});
const refundTick=trackTask('refund-completion-api',15000,settleDueRefunds);
const mailTick=trackTask('mailer-api',15000,async()=>{await beatWorker('notifications');await dispatchCommerceReminders();await deliverOutboxBatch(20)});
const runMail=()=>mailTick().catch(error=>logger.error('Mailer failed',{error:error.message}));
const mailTimer=setInterval(runMail,15000);mailTimer.unref?.();runMail();
const app = createApp();
startPaymentMonitor();
const careTimer = setInterval(() => {
  careTick().catch((error) => logger.error('Care reminders failed', { error: error.message }));
}, 30000);
const refundTimer = setInterval(() => {
  refundTick().catch((error) => logger.error('Refund completion failed', { error: error.message }));
}, 15000);
careTimer.unref?.();
refundTimer.unref?.();
careTick().catch((error) => logger.error('Care reminders failed', { error: error.message }));
refundTick().catch((error) => logger.error('Refund completion failed', { error: error.message }));
const server = app.listen(env.port, () => {
  logger.info('Petlov API listening', { port: env.port });
});

ping()
  .then(() => logger.info('Database connection verified'))
  .catch((error) => logger.error('Database connection unavailable', { error: error.message }));

async function shutdown() {
  clearInterval(mailTimer);
  clearInterval(careTimer);
  clearInterval(refundTimer);
  server.close();
  await pool.end();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

module.exports = { app };
