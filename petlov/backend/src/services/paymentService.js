const { query, exec, withTransaction } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');
const { uuid, sha256 } = require('../utils/cryptoBox');
const { toMinor } = require('../utils/money');
const { getProvider, resolveProviderCode } = require('../integrations/payments/registry');
const sandbox = require('../integrations/payments/sandboxProvider');
const { availableAssets } = require('./walletService');
const { saveBuffer, readLocal } = require('./storageService');
const { post } = require('./ledgerService');
const { notify } = require('./notificationService');
const { audit } = require('./auditService');

const CUSTOMER_MESSAGES = {
  region_blocked: 'Not available in your region.',
  inactive: 'Currently unavailable in your region.',
  maintenance: 'Currently unavailable in your region.',
  missing_credentials: 'Currently unavailable in your region.',
  provider_outage: 'Currently unavailable in your region.',
};

async function methodsFor({ countryCode, currency, category }) {
  const rows = await query(
    `SELECT m.code, m.name, m.kind, m.active, p.code AS provider_code, p.status AS provider_status,
            r.availability, r.customer_message, r.transaction_category
     FROM payment_methods m
     JOIN payment_providers p ON p.id = m.provider_id
     LEFT JOIN regional_payment_methods r
       ON r.method_id = m.id AND r.country_code = ? AND r.currency_code = ?
      AND (r.transaction_category = ? OR r.transaction_category = 'any')
     ORDER BY m.id`,
    [countryCode, currency, category || 'any'],
  );
  const requested = category || 'any';
  const chosen = new Map();
  for (const row of rows) {
    const current = chosen.get(row.code);
    if (!current || (row.transaction_category === requested && current.transaction_category !== requested)) {
      chosen.set(row.code, row);
    }
  }
  const liveAssets = env.paymentMode === 'sandbox' ? [] : await availableAssets();
  return [...chosen.values()].map((row) => {
    let availability = row.availability;
    let message = row.customer_message;
    if (row.kind === 'crypto' && env.paymentMode !== 'sandbox') {
      availability = liveAssets.length ? 'available' : 'missing_credentials';
      message = liveAssets.length ? null : 'Cryptocurrency payments are not available yet.';
    } else if (!availability) {
      availability = 'region_blocked';
      message = CUSTOMER_MESSAGES.region_blocked;
    } else if (!row.active || row.provider_status === 'inactive') {
      availability = 'inactive';
      message = CUSTOMER_MESSAGES.inactive;
    } else if (row.kind === 'crypto' && env.paymentMode !== 'sandbox' && row.provider_status !== 'live') {
      availability = 'missing_credentials';
      message = CUSTOMER_MESSAGES.missing_credentials;
    } else if (availability !== 'available') {
      message = row.customer_message || CUSTOMER_MESSAGES[availability] || CUSTOMER_MESSAGES.inactive;
    }
    return {
      code: row.code,
      name: row.name,
      kind: row.kind,
      providerCode: row.kind === 'crypto' && env.paymentMode === 'live' ? 'chain' : row.provider_code,
      availability,
      message: availability === 'available' ? null : message,
      assets: row.kind === 'crypto' && availability === 'available' ? (env.paymentMode === 'sandbox' ? sandbox.getSupportedAssets() : liveAssets) : [],
    };
  });
}

async function createIntent(connection, { orderId, methodCode, amountMinor, currency, countryCode, category }) {
  const methods = await methodsFor({ countryCode, currency, category });
  const method = methods.find((item) => item.code === methodCode);
  if (!method) throw new AppError(400, 'method_unavailable', 'Not available in your region.');
  if (method.availability !== 'available') {
    throw new AppError(409, 'method_unavailable', method.message);
  }
  const providerCode = resolveProviderCode(method);
  const created = await exec(
    connection,
    `INSERT INTO payment_intents
      (public_id, order_id, provider_code, method_code, amount_minor, currency_code, status, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 'requires_payment', DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? SECOND))`,
    [uuid(), orderId, providerCode, methodCode, amountMinor.toString(), currency, env.quoteTtl],
  );
  return { id: created.insertId, publicId: (await exec(connection, 'SELECT public_id FROM payment_intents WHERE id = ?', [created.insertId]))[0].public_id };
}

async function attachQuote(connection, intent, { assetCode, networkCode, fiatScale }) {
  const provider = getProvider(intent.provider_code);
  const converted = provider.convertCurrency({
    amountMinor: BigInt(intent.amount_minor),
    from: intent.currency_code,
    to: provider.quoteCurrency || intent.currency_code,
  });
  const quoted = await provider.createPayment({
    amountMinor: converted.amountMinor,
    fiatScale,
    currency: intent.currency_code,
    assetCode,
    networkCode,
    intentPublicId: intent.public_id,
    connection,
  });
  const assets = await exec(connection, 'SELECT id, active FROM supported_crypto_assets WHERE code = ?', [assetCode]);
  if (!assets.length || !assets[0].active) {
    throw new AppError(400, 'asset_unavailable', 'That asset is not enabled.');
  }
  const networks = await exec(
    connection,
    'SELECT id FROM supported_crypto_networks WHERE asset_id = ? AND code = ? AND active = 1',
    [assets[0].id, networkCode],
  );
  if (!networks.length) throw new AppError(400, 'network_unavailable', 'That network is not enabled.');
  await exec(
    connection,
    `INSERT INTO payment_quotes
      (public_id, intent_id, asset_code, network_code, fiat_amount_minor, fiat_currency, crypto_amount, rate, rate_observed_at, rate_source, pay_address, wallet_id, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuid(), intent.id, assetCode, networkCode, intent.amount_minor, intent.currency_code,
      quoted.cryptoAmount, quoted.rate,
      quoted.rateObservedAt ? quoted.rateObservedAt.replace('T', ' ').replace('Z', '') : null,
      quoted.source || null,
      quoted.payAddress, quoted.walletId || null, quoted.expiresAt.replace('T', ' ').replace('Z', ''),
    ],
  );
  await exec(
    connection,
    `UPDATE payment_intents
     SET status = 'pending', provider_reference = ?, checkout_url = ?, provider_fee_minor = ?,
         settlement_currency = ?, settlement_amount_minor = ?
     WHERE id = ?`,
    [
      quoted.providerReference,
      quoted.checkoutUrl || null,
      quoted.providerFeeMinor || '0',
      quoted.settlementCurrency || converted.currency,
      quoted.settlementAmountMinor || converted.amountMinor.toString(),
      intent.id,
    ],
  );
  return quoted;
}

async function quoteForOrder(user, intentPublicId, { assetCode, networkCode }) {
  const intents = await query(
    `SELECT i.*, o.user_id, c.minor_scale
     FROM payment_intents i
     JOIN orders o ON o.id = i.order_id
     JOIN currencies c ON c.code = i.currency_code
     WHERE i.public_id = ?`,
    [intentPublicId],
  );
  if (!intents.length || Number(intents[0].user_id) !== Number(user.id)) {
    throw new AppError(404, 'not_found', 'That payment could not be found.');
  }
  return withTransaction(async (connection) => {
    const locked = await exec(connection, 'SELECT * FROM payment_intents WHERE id = ? FOR UPDATE', [intents[0].id]);
    if (!['requires_payment', 'pending'].includes(locked[0].status)) {
      throw new AppError(409, 'quote_closed', 'This payment is no longer awaiting a quote.');
    }
    const quoted = await attachQuote(connection, locked[0], { assetCode, networkCode, fiatScale: intents[0].minor_scale });
    const saved = await exec(
      connection,
      `SELECT public_id, asset_code, network_code, crypto_amount, rate, pay_address, expires_at, fiat_amount_minor, fiat_currency
       FROM payment_quotes WHERE intent_id = ? ORDER BY id DESC LIMIT 1`,
      [locked[0].id],
    );
    return { ...saved[0], source: quoted.source, intentId: intentPublicId };
  });
}

function payable(order) {
  return order.fundraiser_id
    ? { code: `donations:${order.fundraiser_id}`, name: 'Pet fundraiser funds' }
    : { code: `seller_payable:${order.id}`, name: 'Seller payable' };
}

async function recordLedger(connection, intent, order, status, cryptoReceived, cryptoExpected) {
  const currency = intent.currency_code;
  const fee = BigInt(order.fee_minor)+BigInt(order.buyer_service_fee_minor||0)+BigInt(order.regional_checkout_fee_minor||0);
  const total = BigInt(order.total_minor);
  if (status === 'overpaid') {
    const surplus = (total * (cryptoReceived - cryptoExpected)) / cryptoExpected;
    const held = total + surplus;
    await post(connection, {
      description: `Overpayment held for order ${order.public_id}`,
      referenceType: 'payment_intent',
      referenceId: intent.public_id,
      entries: [
        { code: 'platform_clearing', name: 'Payment clearing', accountType: 'asset', currency, direction: 'debit', amountMinor: held },
        { code: 'customer_overpayment', name: 'Unapplied customer payment', accountType: 'liability', currency, direction: 'credit', amountMinor: held },
      ],
    });
    return;
  }
  const sellerNet = total - fee;
  const entries = [
    { code: 'platform_clearing', name: 'Payment clearing', accountType: 'asset', currency, direction: 'debit', amountMinor: total },
  ];
  if (sellerNet > 0n) {
    entries.push({ ...payable(order), accountType: 'liability', currency, direction: 'credit', amountMinor: sellerNet });
  }
  if (fee > 0n) {
    entries.push({ code: 'platform_fee_income', name: 'Platform fee income', accountType: 'income', currency, direction: 'credit', amountMinor: fee });
  }
  await post(connection, {
    description: `Payment confirmed for order ${order.public_id}`,
    referenceType: 'payment_intent',
    referenceId: intent.public_id,
    entries,
  });
}

async function applyVerifiedEvent(event) {
  return withTransaction(async (connection) => {
    const intents = await exec(connection, 'SELECT * FROM payment_intents WHERE public_id = ? FOR UPDATE', [event.intentId]);
    if (!intents.length) throw new AppError(404, 'not_found', 'That payment could not be found.');
    const intent = intents[0];
    if (['confirmed', 'refunded', 'partially_refunded'].includes(intent.status)) {
      return { status: intent.status, ignored: true };
    }
    const quotes = await exec(
      connection,
      `SELECT * FROM payment_quotes WHERE intent_id = ? ORDER BY id DESC LIMIT 1`,
      [intent.id],
    );
    if (!quotes.length) throw new AppError(409, 'quote_missing', 'This payment has no quote to compare.');
    const quote = quotes[0];
    const asset = sandbox.ASSETS.find((item) => item.code === quote.asset_code);
    const received = toMinor(event.cryptoAmount, asset.scale);
    const expected = toMinor(quote.crypto_amount, asset.scale);
    const required = Number(event.requiredConfirmations || 1);
    const late = intent.status === 'expired' || new Date(quote.expires_at) < new Date();
    let next = 'pending';
    if (!late && Number(event.confirmations || 0) < required) next = 'confirming';
    else if (!late && received === expected) next = 'confirmed';
    else if (!late && received < expected) next = 'underpaid';
    else if (!late) next = 'overpaid';

    const existingTx = await exec(
      connection,
      'SELECT id FROM payment_transactions WHERE intent_id = ? AND provider_event_id = ?',
      [intent.id, event.id],
    );
    if (existingTx.length) {
      await exec(
        connection,
        'UPDATE payment_transactions SET crypto_amount = ?, confirmations = ?, status = ? WHERE id = ?',
        [event.cryptoAmount, event.confirmations || 0, next, existingTx[0].id],
      );
    } else {
      await exec(
        connection,
        `INSERT INTO payment_transactions (intent_id, provider_event_id, tx_reference, crypto_amount, confirmations, status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [intent.id, event.id, event.txReference || null, event.cryptoAmount, event.confirmations || 0, next],
      );
    }
    if (next === 'confirming') {
      await exec(connection, 'UPDATE payment_intents SET status = ? WHERE id = ?', ['confirming', intent.id]);
      return { status: 'confirming', intentId: intent.public_id };
    }
    if (late) {
      const openLate = await exec(connection, "SELECT id FROM reconciliation_records WHERE intent_id = ? AND status = 'open'", [intent.id]);
      if (!openLate.length) {
        await exec(
          connection,
          `INSERT INTO reconciliation_records (intent_id, status, note) VALUES (?, 'open', 'Late payment received after expiry. Not applied automatically.')`,
          [intent.id],
        );
      }
      return { status: 'late', intentId: intent.public_id };
    }
    await exec(connection, 'UPDATE payment_intents SET status = ? WHERE id = ?', [next, intent.id]);
    const orders = await exec(connection, 'SELECT o.*, d.fundraiser_id FROM orders o LEFT JOIN pet_donations d ON d.order_id=o.id WHERE o.id=? FOR UPDATE', [intent.order_id]);
    const order = orders[0];
    if (next === 'confirmed') {
      await exec(connection, `UPDATE orders SET status = 'paid' WHERE id = ? AND status = 'pending_payment'`, [order.id]);
      await exec(
        connection,
        `INSERT INTO order_status_history (order_id, from_status, to_status, note) VALUES (?, 'pending_payment', 'paid', 'Payment confirmed')`,
        [order.id],
      );
      if (order.fundraiser_id) {
        await recordLedger(connection, intent, order, 'confirmed', received, expected);
        await notify(connection, {
          userId: order.user_id, kind:'payment_received', title:'Donation confirmed',
          body: intent.provider_code === 'sandbox' ? 'Test donation recorded. No funds were transferred.' : 'Thank you for your donation. Your payment has been confirmed.',
          data: { donationPayment: intent.public_id }, dedupeKey: `payment:${intent.public_id}`,
        });
        return { status: next, intentId: intent.public_id };
      }
      await exec(
        connection,
        `INSERT INTO shipments (seller_order_id, status)
         SELECT so.id, 'preparing' FROM seller_orders so
         WHERE so.order_id = ?
           AND EXISTS (SELECT 1 FROM order_items oi WHERE oi.seller_order_id = so.id AND oi.item_type = 'product')
           AND NOT EXISTS (SELECT 1 FROM shipments s WHERE s.seller_order_id = so.id)`,
        [order.id],
      );
      await recordLedger(connection, intent, order, 'confirmed', received, expected);
      await exec(
        connection,
        `UPDATE animal_listings l
         JOIN order_items oi ON oi.listing_id = l.id
         SET l.status = 'handover_pending'
         WHERE oi.order_id = ? AND oi.item_type = 'animal' AND l.status = 'purchase_pending'`,
        [order.id],
      );
      const animals = await exec(
        connection,
        `SELECT oi.listing_id, l.animal_record_id, l.created_by
         FROM order_items oi JOIN animal_listings l ON l.id = oi.listing_id
         WHERE oi.order_id = ? AND oi.item_type = 'animal'`,
        [order.id],
      );
      for (const animal of animals) {
        await exec(
          connection,
          `INSERT INTO animal_transfers
            (animal_record_id, listing_id, order_id, from_user_id, to_user_id, status)
           VALUES (?, ?, ?, ?, ?, 'awaiting_handover')`,
          [animal.animal_record_id, animal.listing_id, order.id, animal.created_by, order.user_id],
        );
      }
      await exec(
        connection,
        `UPDATE seller_orders SET status = 'seller_confirmation_pending'
         WHERE order_id = ? AND status = 'pending_payment'`,
        [order.id],
      );
      await notify(connection, {
        userId: order.user_id,
        kind: 'payment_received',
        title: 'Payment confirmed',
        body: 'The payment provider confirmed your payment. Ownership transfers only after handover is confirmed.',
        data:{orderId:order.public_id},
        dedupeKey: `payment:${intent.public_id}`,
      });
      const sellers = await exec(
        connection,
        `SELECT om.user_id
         FROM seller_orders so
         JOIN organization_members om ON om.organization_id = so.organization_id
         WHERE so.order_id = ? AND om.status = 'active'`,
        [order.id],
      );
      for (const seller of sellers) {
        await notify(connection, {
          userId: seller.user_id,
          kind: 'order_received',
          title: 'New paid order',
          body: 'A buyer payment was confirmed. Review the order before handover.',
          dedupeKey: `order-paid:${order.public_id}:${seller.user_id}`,
        });
      }
    } else if (next === 'underpaid') {
      await notify(connection, {
        userId: order.user_id,
        kind: 'payment_received',
        title: 'Payment is short',
        body: order.fundraiser_id ? 'Your donation payment is below the quoted amount. Contact support before sending more.' : 'The amount received is less than the quoted amount. The order is not confirmed.',
        data: order.fundraiser_id ? {donationPayment:intent.public_id} : {orderId:order.public_id},
        dedupeKey: `underpay:${intent.public_id}`,
      });
    } else if (next === 'overpaid') {
      await exec(connection, `UPDATE orders SET status = 'payment_review' WHERE id = ?`, [order.id]);
      await recordLedger(connection, intent, order, 'overpaid', received, expected);
      await exec(
        connection,
        `INSERT INTO reconciliation_records (intent_id, status, note) VALUES (?, 'open', 'Overpayment is held for review and does not complete the order.')`,
        [intent.id],
      );
    }
    return { status: next, intentId: intent.public_id };
  });
}

async function ingestWebhook(providerCode, rawBody, signature) {
  const provider = getProvider(providerCode);
  const event = provider.verifyWebhook(rawBody, signature);
  const existing = await query(
    'SELECT status FROM payment_webhook_events WHERE provider_code = ? AND event_id = ?',
    [providerCode, event.id],
  );
  if (existing.length && existing[0].status === 'applied') return { duplicate: true };
  if (!existing.length) {
    await query(
      `INSERT INTO payment_webhook_events (provider_code, event_id, payload_hash, status) VALUES (?, ?, ?, 'received')`,
      [providerCode, event.id, sha256(rawBody)],
    );
  }
  try {
    const result = await applyVerifiedEvent(event);
    await query(
      `UPDATE payment_webhook_events SET status = 'applied' WHERE provider_code = ? AND event_id = ?`,
      [providerCode, event.id],
    );
    if (result.ignored) return { duplicate: true, status: result.status };
    return result;
  } catch (error) {
    await query(
      `UPDATE payment_webhook_events SET status = 'failed' WHERE provider_code = ? AND event_id = ?`,
      [providerCode, event.id],
    );
    throw error;
  }
}

async function paymentView(user, intentPublicId) {
  const rows = await query(
    `SELECT i.public_id, i.status, i.amount_minor, i.currency_code, i.method_code, i.expires_at,
            i.checkout_url, i.provider_fee_minor, o.user_id, o.public_id AS order_id,
            (SELECT f.name FROM pet_donations d JOIN pet_fundraisers f ON f.id=d.fundraiser_id WHERE d.order_id=o.id) AS donation,
            o.subtotal_minor, o.shipping_minor, o.tax_minor, o.buyer_service_fee_minor, o.buyer_service_fee_bps,
            o.regional_checkout_fee_minor, o.regional_checkout_fee_bps, o.total_minor
     FROM payment_intents i JOIN orders o ON o.id = i.order_id
     WHERE i.public_id = ?`,
    [intentPublicId],
  );
  if (!rows.length || Number(rows[0].user_id) !== Number(user.id)) {
    throw new AppError(404, 'not_found', 'That payment could not be found.');
  }
  const quotes = await query(
    `SELECT q.asset_code, q.network_code, q.crypto_amount, q.rate, q.pay_address, q.expires_at, q.status
     FROM payment_quotes q JOIN payment_intents i ON i.id = q.intent_id
     WHERE i.public_id = ? ORDER BY q.id DESC LIMIT 1`,
    [intentPublicId],
  );
  return {
    id: rows[0].public_id,
    orderId: rows[0].order_id,
    donation: rows[0].donation,
    status: rows[0].status,
    amount: String(rows[0].amount_minor),
    currency: rows[0].currency_code,
    method: rows[0].method_code,
    expiresAt: rows[0].expires_at,
    checkoutUrl: rows[0].checkout_url,
    providerFee: String(rows[0].provider_fee_minor || 0),
    receipt: {
      subtotal: String(rows[0].subtotal_minor),
      shipping: String(rows[0].shipping_minor),
      tax: String(rows[0].tax_minor),
      serviceFee: String(rows[0].buyer_service_fee_minor || 0),
      serviceFeeBps: Number(rows[0].buyer_service_fee_bps || 0),
      regionalFee: String(rows[0].regional_checkout_fee_minor || 0),
      regionalFeeBps: Number(rows[0].regional_checkout_fee_bps || 0),
      total: String(rows[0].total_minor),
    },
    quote: quotes[0] || null,
    sandbox: env.paymentMode === 'sandbox',
    automaticVerification: env.paymentMode === 'sandbox' ? true : await verificationAvailable(quotes[0] && quotes[0].network_code),
    submission: await latestSubmission(rows[0].public_id),
  };
}

async function verificationAvailable(network) {
  if (!network || env.paymentMode === 'sandbox') return env.paymentMode === 'sandbox';
  const rows = await query('SELECT status, checked_at FROM chain_worker_heartbeats WHERE network_code = ?', [network]);
  if (!rows.length) return false;
  const age = Date.now() - new Date(rows[0].checked_at).getTime();
  return rows[0].status === 'ok' && age < 5 * 60 * 1000;
}

async function latestSubmission(intentPublicId) {
  const rows = await query(
    `SELECT s.public_id AS id, s.status, s.created_at
     FROM payment_submissions s JOIN payment_intents i ON i.id = s.intent_id
     WHERE i.public_id = ? ORDER BY s.id DESC LIMIT 1`,
    [intentPublicId],
  );
  return rows[0] || null;
}

async function submitEvidence(user, intentPublicId, { txHash, note, file }) {
  if (env.paymentMode === 'sandbox') {
    throw new AppError(409, 'unavailable', 'Payment confirmation is handled automatically.');
  }
  const rows = await query(
    `SELECT i.id, i.status, q.network_code
     FROM payment_intents i JOIN orders o ON o.id = i.order_id
     LEFT JOIN payment_quotes q ON q.intent_id = i.id
     WHERE i.public_id = ? AND o.user_id = ?
     ORDER BY q.id DESC LIMIT 1`,
    [intentPublicId, user.id],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That payment could not be found.');
  if (await verificationAvailable(rows[0].network_code)) {
    throw new AppError(409, 'unavailable', 'This payment is being confirmed automatically.');
  }
  if (!file) throw new AppError(400, 'file_required', 'Upload the payment receipt.');
  const hash = String(txHash || '').trim();
  if (hash.length < 8 || hash.length > 128) throw new AppError(400, 'invalid_reference', 'Enter the transaction reference.');
  const saved = await saveBuffer(file.buffer, 'payment-evidence');
  const publicId = uuid();
  await query(
    `INSERT INTO payment_submissions (public_id, intent_id, user_id, tx_hash, note, storage_key, mime_type, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'under_review')`,
    [publicId, rows[0].id, user.id, hash, String(note || '').slice(0, 1000), saved.key, saved.mime],
  );
  await query("UPDATE payment_intents SET status = 'review' WHERE id = ? AND status IN ('pending', 'requires_payment', 'confirming', 'expired', 'detected')", [rows[0].id]);
  await notify(null,{userId:user.id,kind:'payment_received',title:'Payment evidence received',body:'Your receipt is awaiting review. Your payment is not confirmed until the transaction is verified.',dedupeKey:'payment-evidence:'+publicId});
  return { id: publicId, status: 'under_review' };
}

async function listReviews(filters = {}) {
  const from = `FROM payment_submissions s
     JOIN payment_intents i ON i.id = s.intent_id
     JOIN orders o ON o.id = i.order_id
     LEFT JOIN user_profiles p ON p.user_id = s.user_id
     LEFT JOIN payment_quotes q ON q.id = (SELECT MAX(q2.id) FROM payment_quotes q2 WHERE q2.intent_id = i.id)`;
  const fields = `s.public_id AS id, s.status, s.tx_hash, s.note, s.mime_type, s.created_at,
            (s.storage_key IS NOT NULL) AS has_evidence,
            i.public_id AS intent_id, i.status AS payment_status, i.amount_minor, i.currency_code,
            q.crypto_amount, q.asset_code, q.network_code, q.pay_address, q.rate,
            COALESCE(w.required_confirmations, 1) AS required_confirmations,
            p.display_name AS customer, o.public_id AS order_id,
            (SELECT confirmations FROM payment_transactions t WHERE t.intent_id = i.id AND t.tx_reference = s.tx_hash ORDER BY t.id DESC LIMIT 1) AS confirmations`;
  const joins = from + ' LEFT JOIN receiving_wallets w ON w.id=q.wallet_id';
  if(filters.paged !== '1') return query('SELECT '+fields+' '+joins+' ORDER BY s.id DESC LIMIT 50');
  const page=Math.max(1,Math.min(100000,parseInt(filters.page,10)||1)), pageSize=20;
  const status=String(filters.status||'all'), search=String(filters.search||'').trim().slice(0,120);
  const where=[], params=[];
  if(status==='open')where.push("s.status IN ('under_review','information_required','escalated')");
  else if(status!=='all'){where.push('s.status=?');params.push(status)}
  if(search){where.push('(s.public_id LIKE ? OR i.public_id LIKE ? OR o.public_id LIKE ? OR p.display_name LIKE ? OR s.tx_hash LIKE ?)');params.push(...Array(5).fill('%'+search+'%'))}
  const filter=where.length?' WHERE '+where.join(' AND '):'';
  const [total]=await query('SELECT COUNT(*) n '+from+filter,params);
  const counts=await query('SELECT status,COUNT(*) n FROM payment_submissions GROUP BY status');
  const rows=await query('SELECT '+fields+' '+joins+filter+' ORDER BY s.id DESC LIMIT '+pageSize+' OFFSET '+((page-1)*pageSize),params);
  return {rows,total:Number(total.n),page,pageSize,counts:Object.fromEntries(counts.map(r=>[r.status,Number(r.n)]))};
}

async function readEvidence(actor, submissionId, { admin }) {
  const rows = await query(
    `SELECT s.storage_key, s.mime_type, s.user_id
     FROM payment_submissions s WHERE s.public_id = ?`,
    [submissionId],
  );
  if (!rows.length || !rows[0].storage_key) throw new AppError(404, 'not_found', 'That receipt could not be found.');
  if (!admin && Number(rows[0].user_id) !== Number(actor.id)) throw new AppError(404, 'not_found', 'That receipt could not be found.');
  return { buffer: await readLocal(rows[0].storage_key), mime: rows[0].mime_type };
}

async function createRefundRecord(actor, intentPublicId, amountMinor, reason) {
  const intents = await query('SELECT * FROM payment_intents WHERE public_id = ?', [intentPublicId]);
  if (!intents.length) throw new AppError(404, 'not_found', 'That payment could not be found.');
  const intent = intents[0];
  if (!['confirmed', 'overpaid', 'partially_refunded'].includes(intent.status)) {
    throw new AppError(409, 'refund_unavailable', 'This payment cannot be refunded.');
  }
  if (amountMinor <= 0n) throw new AppError(400, 'invalid_refund', 'Enter a refund amount.');
  const prior = await query(
    `SELECT COALESCE(SUM(amount_minor), 0) AS total FROM payment_refunds WHERE intent_id = ? AND status <> 'failed'`,
    [intent.id],
  );
  const alreadyRefunded = BigInt(prior[0].total);
  const orderRows = await query('SELECT total_minor FROM orders WHERE id = ?', [intent.order_id]);
  const orderTotal = BigInt(orderRows[0].total_minor);
  if (alreadyRefunded + amountMinor > orderTotal) {
    throw new AppError(409, 'refund_exceeds_payment', 'The refund is larger than the amount still available.');
  }
  const fullyRefunded = alreadyRefunded + amountMinor === orderTotal;
  const provider = getProvider(intent.provider_code);
  if(!env.isTest||intent.provider_code!=='sandbox')throw new AppError(409,'refund_workflow_required','Use the order refund workflow to record and verify a cryptocurrency refund.');
  const remote = await provider.createRefund({ amountMinor, intent });
  if(remote.status!=='submitted')throw new AppError(409,'refund_provider_unavailable','The refund provider did not accept this request.');
  const publicId = uuid();
  await withTransaction(async (connection) => {
    await exec(
      connection,
      `INSERT INTO payment_refunds (public_id, intent_id, amount_minor, currency_code, status, reason, provider_reference)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [publicId, intent.id, amountMinor.toString(), intent.currency_code, remote.status === 'submitted' ? 'submitted' : 'provider_unavailable', reason, remote.providerReference],
    );
    const orders = await exec(connection, 'SELECT o.*, d.fundraiser_id FROM orders o LEFT JOIN pet_donations d ON d.order_id=o.id WHERE o.id=?', [intent.order_id]);
    await post(connection, {
      description: `Refund allocation for order ${orders[0].public_id}`,
      referenceType: 'payment_refund',
      referenceId: publicId,
      entries: [
        {
          ...payable(orders[0]),
          accountType: 'liability',
          currency: intent.currency_code,
          direction: 'debit',
          amountMinor,
        },
        {
          code: 'platform_clearing',
          name: 'Payment clearing',
          accountType: 'asset',
          currency: intent.currency_code,
          direction: 'credit',
          amountMinor,
        },
      ],
    });
    const orderStatus = fullyRefunded ? 'refunded' : 'partially_refunded';
    await exec(connection, 'UPDATE orders SET status = ? WHERE id = ?', [orderStatus, intent.order_id]);
    await exec(connection, 'UPDATE payment_intents SET status = ? WHERE id = ?', [orderStatus, intent.id]);
    if (fullyRefunded) {
      await exec(connection, `UPDATE order_items SET fulfillment_status = 'refunded' WHERE order_id = ?`, [intent.order_id]);
      await exec(connection, `UPDATE seller_orders SET status = 'refunded' WHERE order_id = ?`, [intent.order_id]);
      await exec(
        connection,
        `UPDATE animal_listings l
         JOIN order_items oi ON oi.listing_id = l.id
         SET l.status = 'published'
         WHERE oi.order_id = ? AND l.status = 'handover_pending'`,
        [intent.order_id],
      );
      await exec(
        connection,
        `UPDATE animal_transfers
         SET status = 'cancelled', cancellation_reason = ?
         WHERE order_id = ? AND status = 'awaiting_handover'`,
        [reason, intent.order_id],
      );
    }
    await audit(connection, {
      actorUserId: actor.id,
      action: 'payment.refund_recorded',
      entityType: 'payment_refund',
      entityId: publicId,
    });
  });
  return { id: publicId, status: 'submitted', orderStatus: fullyRefunded ? 'refunded' : 'partially_refunded' };
}

async function expireStalePayments() {
  const rows = await query(
    `SELECT id FROM payment_intents
     WHERE status IN ('requires_payment', 'pending', 'underpaid')
       AND expires_at < CURRENT_TIMESTAMP(3)
     LIMIT 25`,
  );
  let expired = 0;
  for (const row of rows) {
    await withTransaction(async (connection) => {
      const intents = await exec(connection, 'SELECT * FROM payment_intents WHERE id = ? FOR UPDATE', [row.id]);
      if (!intents.length || !['requires_payment', 'pending', 'underpaid'].includes(intents[0].status)) return;
      const intent = intents[0];
      await exec(connection, `UPDATE payment_intents SET status = 'expired' WHERE id = ?`, [intent.id]);
      const orders = await exec(connection, 'SELECT o.*, d.fundraiser_id FROM orders o LEFT JOIN pet_donations d ON d.order_id=o.id WHERE o.id=? FOR UPDATE', [intent.order_id]);
      const order = orders[0];
      if (order && order.status === 'pending_payment') {
        await exec(connection, `UPDATE orders SET status = 'cancelled' WHERE id = ?`, [order.id]);
        const items = await exec(connection, 'SELECT variant_id, quantity FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL', [order.id]);
        for (const item of items) {
          await exec(
            connection,
            'UPDATE inventory SET quantity = quantity + ? WHERE variant_id = ? ORDER BY warehouse_id LIMIT 1',
            [item.quantity, item.variant_id],
          );
        }
        await exec(
          connection,
          `UPDATE animal_listings l
           JOIN order_items oi ON oi.listing_id = l.id
           SET l.status = 'published'
           WHERE oi.order_id = ? AND l.status = 'purchase_pending'`,
          [order.id],
        );
        await exec(
          connection,
          `UPDATE animal_reservations r
           JOIN order_items oi ON oi.listing_id = r.listing_id
           SET r.status = 'expired', r.active_listing_id = NULL
           WHERE oi.order_id = ? AND r.status = 'active'`,
          [order.id],
        );
        await notify(connection, {
          userId: order.user_id,
          kind: 'payment_expired',
          title: 'Payment window closed',
          data: order.fundraiser_id ? {donationPayment:intent.public_id} : undefined,
          body: order.fundraiser_id ? 'Your donation quote expired before confirmation. Check the payment status before trying again.' : 'The payment window for your order closed before the provider confirmed it. The animal is available again if it was part of the order.',
          dedupeKey: `expired:${intent.public_id}`,
        });
      }
      expired += 1;
    });
  }
  return expired;
}

async function listPayments() {
  return query(
    `SELECT i.public_id AS id, i.status, i.amount_minor, i.currency_code, i.provider_code, i.provider_fee_minor,
            i.checkout_url, i.provider_reference, i.settlement_currency, i.settlement_amount_minor,
            o.public_id AS order_id, o.status AS order_status
     FROM payment_intents i JOIN orders o ON o.id = i.order_id
     ORDER BY i.id DESC LIMIT 50`,
  );
}

async function listReconciliation() {
  return query(
    `SELECT i.public_id AS intent_id, i.status AS intent_status, i.amount_minor, i.currency_code, r.status, r.note, r.created_at
     FROM reconciliation_records r JOIN payment_intents i ON i.id = r.intent_id
     WHERE r.status = 'open'
     ORDER BY r.id DESC LIMIT 50`,
  );
}

async function reviewReconciliation(intentPublicId) {
  const rows = await query(
    `SELECT r.id, i.status FROM reconciliation_records r
     JOIN payment_intents i ON i.id = r.intent_id
     WHERE i.public_id = ? AND r.status = 'open'`,
    [intentPublicId],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'There is no open reconciliation for that payment.');
  if (!['confirmed', 'overpaid', 'underpaid', 'refunded', 'partially_refunded'].includes(rows[0].status)) {
    throw new AppError(409, 'still_open', 'This payment has no verified provider result to reconcile yet.');
  }
  await query(`UPDATE reconciliation_records SET status = 'reviewed' WHERE id = ?`, [rows[0].id]);
  return { intentId: intentPublicId, status: 'reviewed' };
}

module.exports = {
  methodsFor,
  createIntent,
  attachQuote,
  quoteForOrder,
  ingestWebhook,
  paymentView,
  createRefundRecord,
  expireStalePayments,
  listPayments,
  listReconciliation,
  reviewReconciliation,
  submitEvidence,
  listReviews,
  readEvidence,
  applyVerifiedEvent,
  CUSTOMER_MESSAGES,
};
