const { query, exec } = require('../config/db');
const { sendMail } = require('./mailer');
const logger = require('../utils/logger');

async function preference(connection, userId, kind) {
  const runner = connection ? (sql, params) => exec(connection, sql, params) : query;
  const rows = await runner(
    'SELECT in_app, email, push FROM notification_preferences WHERE user_id = ? AND kind = ?',
    [userId, kind],
  );
  if (!rows.length) return { in_app: 1, email: 1, push: 0 };
  return rows[0];
}

async function notify(connection, { userId, kind, title, body, data, dedupeKey, email, inApp }) {
  const prefs = await preference(connection, userId, kind);
  const sendEmail = kind==='security_alert' || (email === undefined ? Boolean(Number(prefs.email)) : Boolean(email)) && Boolean(Number(prefs.email));
  const visible = Boolean(Number(prefs.in_app)) && inApp !== false;
  if (!visible && !sendEmail) return null;
  const runner = connection ? (sql, params) => exec(connection, sql, params) : query;
  const inserted = await runner(
    `INSERT INTO notifications (user_id, kind, title, body, data_json, in_app_visible)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, kind, title, body, data ? JSON.stringify(data) : null, visible ? 1 : 0],
  );
  if (sendEmail) {
    try {
      await runner(
        `INSERT INTO notification_outbox (notification_id, channel, dedupe_key)
         VALUES (?, 'email', ?)`,
        [inserted.insertId, dedupeKey || null],
      );
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
    }
  }
  return inserted.insertId;
}

async function deliverOutboxBatch(limit) {
  // A crashed SMTP session has an uncertain outcome. Do not blindly resend it.
  await query("UPDATE notification_outbox SET status='failed', last_error='delivery_outcome_unknown' WHERE status='sending' AND (claimed_at IS NULL OR claimed_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE))");
  const due = await query(
    `SELECT o.id, o.notification_id, o.attempts, n.title, n.body, n.kind, n.data_json, n.user_id, o.dedupe_key, u.email
     FROM notification_outbox o
     JOIN notifications n ON n.id = o.notification_id
     JOIN users u ON u.id = n.user_id
     WHERE o.channel = 'email' AND o.status = 'pending' AND o.next_attempt_at <= CURRENT_TIMESTAMP(3)
     ORDER BY o.id
     LIMIT ?`,
    [limit || 20],
  );
  let sent = 0;
  for (const row of due) {
    const claim=await query(`UPDATE notification_outbox SET status = 'sending', claimed_at=UTC_TIMESTAMP(3) WHERE id = ? AND status = 'pending'`, [row.id]);
    if(!claim.affectedRows)continue;
    let data={};try{data=typeof row.data_json==='string'?JSON.parse(row.data_json):row.data_json||{}}catch{}
    const prefs=await preference(null,row.user_id,row.kind);
    if(row.kind!=='security_alert' && !Number(prefs.email)){
      await query("UPDATE notification_outbox SET status='skipped',last_error='email_preference_disabled' WHERE id=?",[row.id]);continue;
    }
    if(row.kind==='care_reminder' && data.reminderId){
      const [valid]=await query(`SELECT r.id FROM owner_care_reminders r JOIN animal_owners a ON a.animal_record_id=r.animal_record_id AND a.user_id=r.owner_user_id AND a.is_current=1 AND a.current_marker=r.animal_record_id WHERE r.public_id=? AND r.owner_user_id=? AND r.notify_email=1 AND r.status IN ('active','completed') AND (? IS NULL OR r.schedule_version=?)`,[data.reminderId,row.user_id,data.version??null,data.version??null]);
      if(!valid){await query("UPDATE notification_outbox SET status='skipped',last_error='reminder_changed' WHERE id=?",[row.id]);continue;}
    }
    if(row.kind==='payment_reminder' || row.kind==='refund_wallet_reminder'){
      const [valid]=await query(row.kind==='payment_reminder'?"SELECT o.id FROM orders o WHERE o.public_id=? AND o.user_id=? AND o.status='pending_payment' AND EXISTS(SELECT 1 FROM payment_intents p WHERE p.order_id=o.id AND p.status IN ('requires_payment','pending','underpaid') AND p.expires_at>UTC_TIMESTAMP(3))":"SELECT o.id FROM orders o LEFT JOIN crypto_refund_requests r ON r.order_id=o.id WHERE o.public_id=? AND o.user_id=? AND o.status='paid' AND (r.status='awaiting_wallet' OR (r.id IS NULL AND EXISTS(SELECT 1 FROM seller_orders s WHERE s.order_id=o.id AND s.status='refund_pending')))",[data.orderId,row.user_id]);
      if(!valid){await query("UPDATE notification_outbox SET status='skipped',last_error='order_status_changed' WHERE id=?",[row.id]);continue;}
    }
    const text=row.kind==='message'?'You have a new message in your Loving Hearts Pet inbox. Sign in to read it.':row.body;
    let result;try{result=await sendMail({ to: row.email, subject: row.kind==='care_reminder'?row.title:row.kind==='message'?'You have a new Loving Hearts Pet message':row.title, text, kind:row.kind,data, messageKey:row.id });}catch{result={accepted:false,reason:'render_failed'}};
    if (result.accepted) {
      sent += 1;
      await query(`UPDATE notification_outbox SET status = 'sent', sent_at=UTC_TIMESTAMP(3), attempts=attempts+1,last_error=NULL,provider_message_id=? WHERE id = ?`, [result.messageId||null,row.id]);
    } else if (row.attempts >= 4) {
      await query(
        `UPDATE notification_outbox SET status = 'failed', attempts = attempts + 1, last_error = ? WHERE id = ?`,
        [result.reason || 'delivery_failed', row.id],
      );
    } else {
      await query(
        `UPDATE notification_outbox
         SET status = 'pending', attempts = attempts + 1, last_error = ?,
             next_attempt_at = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL 5 MINUTE)
         WHERE id = ?`,
        [result.reason || 'delivery_failed', row.id],
      );
    }
  }
  return sent;
}

async function listForUser(userId) {
  return query(
    `SELECT id, kind, title, body, read_at, data_json, created_at
     FROM notifications WHERE user_id = ? AND in_app_visible=1 ORDER BY id DESC LIMIT 50`,
    [userId],
  );
}

async function markRead(userId, id) {
  await query(
    `UPDATE notifications SET read_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND user_id = ?`,
    [id, userId],
  );
}

async function unreadCount(userId) {
  const rows = await query(
    `SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND in_app_visible=1 AND read_at IS NULL`,
    [userId],
  );
  return Number(rows[0].total);
}

module.exports = { notify, deliverOutboxBatch, listForUser, markRead, unreadCount };
