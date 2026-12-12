const { query } = require('../config/db');

async function audit(connection, { actorUserId, action, entityType, entityId, metadata, ip }) {
  const runner = connection || { query: (sql, params) => query(sql, params).then((rows) => [rows]) };
  await runner.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata, ip_address)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      actorUserId || null,
      action,
      entityType,
      entityId == null ? null : String(entityId),
      metadata ? JSON.stringify(metadata) : null,
      ip || null,
    ],
  );
}

async function securityEvent(connection, { userId, kind, ip, metadata }) {
  const runner = connection || { query: (sql, params) => query(sql, params).then((rows) => [rows]) };
  await runner.query(
    `INSERT INTO security_events (user_id, kind, ip_address, metadata) VALUES (?, ?, ?, ?)`,
    [userId || null, kind, ip || null, metadata ? JSON.stringify(metadata) : null],
  );
}

module.exports = { audit, securityEvent };
