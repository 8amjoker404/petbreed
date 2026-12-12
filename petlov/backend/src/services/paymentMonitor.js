const { query, withTransaction, exec } = require('../config/db');
const { env } = require('../config/env');
const { adapterFor } = require('../integrations/chain/adapters');
const { assetByCode, tokenFor } = require('../integrations/chain/assets');
const { attribute } = require('../integrations/chain/quote');
const { applyVerifiedEvent } = require('./paymentService');

const NETWORKS = ['bitcoin', 'ethereum', 'tron', 'solana', 'bnb'];
let timer = null;
let running = false;

async function beat(network, status, detail) {
  await query(
    `INSERT INTO chain_worker_heartbeats (network_code, status, detail, checked_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE status = VALUES(status), detail = VALUES(detail), checked_at = CURRENT_TIMESTAMP(3)`,
    [network, status, String(detail || '').slice(0, 255)],
  );
}

async function watchNetwork(network) {
  const adapter = adapterFor(network);
  if (!adapter) return;
  try {
    const health = await adapter.check();
    await beat(network, 'ok', health.detail);
  } catch (error) {
    await beat(network, 'unavailable', 'Verification is not reachable.');
    await query(
      `INSERT INTO reconciliation_records (intent_id, status, note)
       SELECT i.id, 'open', ?
       FROM payment_intents i
       JOIN payment_quotes q ON q.intent_id = i.id
       WHERE q.network_code = ? AND i.provider_code = 'chain' AND i.status IN ('pending', 'confirming', 'detected')
         AND NOT EXISTS (SELECT 1 FROM reconciliation_records r WHERE r.intent_id = i.id AND r.status = 'open' AND r.note LIKE 'Verification%')
       LIMIT 5`,
      [`Verification paused for ${network}.`, network],
    ).catch(() => {});
    return;
  }
  const quotes = await query(
    `SELECT q.id, q.crypto_amount, q.pay_address, q.asset_code, q.network_code, q.expires_at,
            i.public_id AS intent_id, i.status AS intent_status, w.required_confirmations
     FROM payment_quotes q
     JOIN payment_intents i ON i.id = q.intent_id
     LEFT JOIN receiving_wallets w ON w.id = q.wallet_id
     WHERE q.network_code = ? AND i.provider_code = 'chain'
       AND i.status IN ('pending', 'requires_payment', 'detected', 'confirming', 'expired', 'underpaid')
       AND q.expires_at > DATE_SUB(CURRENT_TIMESTAMP(3), INTERVAL 1 DAY)`,
    [network],
  );
  const groups = new Map();
  for (const quote of quotes) {
    const key = `${quote.asset_code}:${quote.pay_address}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(quote);
  }
  for (const group of groups.values()) {
    const asset = assetByCode(group[0].asset_code);
    const token = tokenFor(group[0].asset_code, network);
    let incoming = [];
    try {
      incoming = await adapter.incoming(group[0].pay_address, group[0].asset_code);
    } catch (error) {
      await beat(network, 'unavailable', 'Transaction lookup failed.');
      continue;
    }
    for (const transfer of incoming) {
      const decision = attribute(group.map((quote) => ({ ...quote, contract: token && token.contract })), { ...transfer, scale: asset.scale });
      if (decision.review) {
        await query(
          `INSERT INTO reconciliation_records (intent_id, status, note)
           SELECT id, 'open', 'More than one order matches this transfer. It was not assigned.'
           FROM payment_intents WHERE public_id = ? AND NOT EXISTS (
             SELECT 1 FROM reconciliation_records r WHERE r.intent_id = payment_intents.id AND r.status = 'open'
           )`,
          [group[0].intent_id],
        );
        continue;
      }
      if (!decision.quote) continue;
      const eventId = `chain:${network}:${transfer.hash}:${transfer.index}`;
      try {
        await query(
          `INSERT INTO chain_transfers (network_code, tx_hash, output_index, quote_id, amount_text, confirmations, status)
           SELECT ?, ?, ?, q.id, ?, ?, 'observed' FROM payment_quotes q WHERE q.id = ?`,
          [network, transfer.hash, transfer.index, transfer.amount, transfer.confirmations, decision.quote.id],
        );
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
      }
      await applyVerifiedEvent({
        id: eventId,
        intentId: decision.quote.intent_id,
        cryptoAmount: transfer.amount,
        confirmations: transfer.confirmations,
        requiredConfirmations: Number(decision.quote.required_confirmations || 1),
        txReference: transfer.hash,
      });
    }
  }
}

async function tick() {
  if (running || env.paymentMode !== 'live') return;
  running = true;
  try {
    for (const network of NETWORKS) {
      try {
        await watchNetwork(network);
      } catch (error) {
        await beat(network, 'unavailable', 'Monitoring failed.').catch(() => {});
      }
    }
  } finally {
    running = false;
  }
}

function startPaymentMonitor() {
  if (timer || env.paymentMode !== 'live') return;
  timer = setInterval(() => { tick().catch(() => {}); }, 20000);
  if (typeof timer.unref === 'function') timer.unref();
  tick().catch(() => {});
}

async function recheckSubmission(submissionId) {
  const rows = await query(
    `SELECT s.tx_hash, s.intent_id, q.pay_address, q.asset_code, q.network_code, q.crypto_amount, q.id AS quote_id,
            i.public_id AS intent_public_id, w.required_confirmations
     FROM payment_submissions s
     JOIN payment_intents i ON i.id = s.intent_id
     JOIN payment_quotes q ON q.intent_id = i.id
     LEFT JOIN receiving_wallets w ON w.id = q.wallet_id
     WHERE s.public_id = ?
     ORDER BY q.id DESC LIMIT 1`,
    [submissionId],
  );
  if (!rows.length) return { verified: false, detail: 'That payment submission could not be found.' };
  const row = rows[0];
  const adapter = adapterFor(row.network_code);
  const asset = assetByCode(row.asset_code);
  const token = tokenFor(row.asset_code, row.network_code);
  let incoming = [];
  try {
    incoming = await adapter.incoming(row.pay_address, row.asset_code);
  } catch (error) {
    return { verified: false, detail: 'The blockchain could not be reached. The receipt was not accepted as payment.' };
  }
  const decision = attribute([{ ...row, contract: token && token.contract }], { to: row.pay_address, amount: incoming.find((item) => item.hash === row.tx_hash)?.amount || '', scale: asset.scale, contract: token && token.contract });
  const matched = incoming.find((item) => item.hash === row.tx_hash);
  if (!matched) return { verified: false, detail: 'That transaction was not found for the quoted receiving address.' };
  const exact = attribute([{ ...row, contract: token && token.contract, pay_address: row.pay_address, crypto_amount: row.crypto_amount }], { ...matched, scale: asset.scale });
  if (!exact.quote) return { verified: false, detail: 'The transaction does not match the quoted asset, address, and amount.' };
  if (Number(matched.confirmations) < Number(row.required_confirmations || 1)) {
    return { verified: false, detail: 'The transaction is visible but does not have the required confirmations yet.', confirmations: matched.confirmations };
  }
  const applied = await applyVerifiedEvent({
    id: `chain:${row.network_code}:${matched.hash}:${matched.index}`,
    intentId: row.intent_public_id,
    cryptoAmount: matched.amount,
    confirmations: matched.confirmations,
    requiredConfirmations: Number(row.required_confirmations || 1),
    txReference: matched.hash,
  });
  if (applied.status !== 'confirmed') return {verified:false, detail:'The transaction was found but the payment could not be confirmed. Review the payment and reconciliation records.'};
  await query("UPDATE payment_submissions SET status = 'verified' WHERE public_id = ? AND status IN ('under_review','information_required','escalated')", [submissionId]);
  return { verified: true, confirmations: matched.confirmations };
}

async function reviewDecision(actor, submissionId, { action, reason }, ip) {
  const { audit } = require('./auditService');
  const { AppError: ReviewError } = require('../utils/errors');
  if (!['confirm','recheck','reject','information','duplicate','escalate'].includes(action)) throw new ReviewError(400,'invalid_action','Choose a valid review action.');
  const [submission] = await query('SELECT status FROM payment_submissions WHERE public_id=?',[submissionId]);
  if (!submission) throw new ReviewError(404,'not_found','That payment submission could not be found.');
  if (!['under_review','information_required','escalated'].includes(submission.status)) throw new ReviewError(409,'review_closed','This review is already closed.');
  if (!reason || String(reason).trim().length < 8) {
    const { AppError } = require('../utils/errors');
    throw new AppError(400, 'reason_required', 'Enter the reason for this review.');
  }
  if (action === 'confirm') {
    const result = await recheckSubmission(submissionId);
    if (!result.verified) {
      const { AppError } = require('../utils/errors');
      throw new AppError(409, 'not_verified', result.detail);
    }
  } else if (action === 'recheck') {
    return recheckSubmission(submissionId);
  } else if (['reject', 'information', 'duplicate', 'escalate'].includes(action)) {
    const status = { reject: 'rejected', information: 'information_required', duplicate: 'duplicate', escalate: 'escalated' }[action];
    await withTransaction(async (connection) => {
      const rows = await exec(connection, 'SELECT intent_id,status FROM payment_submissions WHERE public_id = ? FOR UPDATE', [submissionId]);
      if (!rows.length) {
        const { AppError } = require('../utils/errors');
        throw new AppError(404, 'not_found', 'That payment submission could not be found.');
      }
      if (!['under_review','information_required','escalated'].includes(rows[0].status)) throw new ReviewError(409,'review_closed','This review is already closed.');
      await exec(connection, 'UPDATE payment_submissions SET status = ? WHERE public_id = ? AND status <> \'verified\'', [status, submissionId]);
      if (action === 'information') {
        await exec(connection, "UPDATE payment_intents SET status = 'information_required' WHERE id = ? AND status <> 'confirmed'", [rows[0].intent_id]);
      }
      await audit(connection, { actorUserId: actor.id, action: `payment.review.${action}`, entityType: 'payment_submission', entityId: submissionId, metadata: { reason: String(reason).slice(0, 500) }, ip });
    });
  }
  if (action === 'confirm') {
    await audit(null, { actorUserId: actor.id, action: 'payment.review.confirm', entityType: 'payment_submission', entityId: submissionId, metadata: { reason: String(reason).slice(0, 500) }, ip });
  }
  return { ok: true };
}

module.exports = { startPaymentMonitor, tick, recheckSubmission, reviewDecision };
