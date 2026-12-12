const { query, withTransaction, exec } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { audit } = require('./auditService');
const { notify } = require('./notificationService');
const { ASSETS, CONFIRMATIONS, validateAddress, assetByCode } = require('../integrations/chain/assets');
const { adapterFor } = require('../integrations/chain/adapters');

const SECRET_FIELDS = ['privateKey', 'private_key', 'seed', 'mnemonic', 'recoveryPhrase', 'secret'];

function rejectSecrets(body) {
  for (const field of SECRET_FIELDS) {
    if (body && body[field]) throw new AppError(400, 'secret_rejected', 'Wallet secrets are not accepted.');
  }
}

function present(row) {
  return {
    id: row.public_id,
    asset: row.asset_code,
    network: row.network_code,
    address: row.address,
    label: row.label,
    enabled: Boolean(row.enabled),
    verificationAvailable: Boolean(row.verification_available),
    requiredConfirmations: Number(row.required_confirmations),
    minimumAmountMinor: String(row.minimum_amount_minor),
    configuredAt: row.configured_at,
    lastConnectivityCheck: row.last_connectivity_check,
    configuredBy: row.configured_by_name || null,
  };
}

async function listWallets() {
  const rows = await query(
    `SELECT w.*, p.display_name AS configured_by_name
     FROM receiving_wallets w LEFT JOIN user_profiles p ON p.user_id = w.configured_by
     WHERE w.replaced_by_id IS NULL
     ORDER BY w.asset_code, w.network_code, w.id DESC`,
  );
  return rows.map(present);
}

async function notifyAdmins(connection, wallet, action) {
  const admins = await exec(
    connection,
    `SELECT DISTINCT ur.user_id
     FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE p.code IN ('finance.read', 'admin.access')`,
  );
  for (const admin of admins) {
    await notify(connection, {
      userId: admin.user_id,
      kind: 'admin_notice',
      title: 'Receiving wallet updated',
      body: `${action}: ${wallet.asset_code} on ${wallet.network_code}.`,
      dedupeKey: `wallet:${wallet.public_id}:${action}:${Date.now()}`,
    });
  }
}

async function checkNetwork(network) {
  const adapter = adapterFor(network);
  if (!adapter) return { ok: false, detail: 'This network is not implemented.' };
  try {
    return await adapter.check();
  } catch (error) {
    return { ok: false, detail: 'Connectivity check failed.' };
  }
}

async function saveWallet(actor, body, ip) {
  rejectSecrets(body);
  const asset = assetByCode(body.asset);
  if (!asset || !asset.networks.includes(body.network)) {
    throw new AppError(400, 'asset_unavailable', 'That asset or network is not supported.');
  }
  if (!validateAddress(body.network, body.address)) {
    throw new AppError(400, 'invalid_address', 'That receiving address is not valid for the selected network.');
  }
  const label = String(body.label || '').trim();
  if (label.length < 2 || label.length > 120) throw new AppError(400, 'invalid_label', 'Enter a wallet label.');
  const confirmations = Number(body.requiredConfirmations || CONFIRMATIONS[body.network]);
  if (!Number.isInteger(confirmations) || confirmations < 1 || confirmations > 1000) {
    throw new AppError(400, 'invalid_confirmations', 'Enter a confirmation requirement.');
  }
  const rawMinimum = String(body.minimumAmountMinor || '0');
  if (!/^\d{1,19}$/.test(rawMinimum)) throw new AppError(400, 'invalid_amount', 'Enter a valid minimum payment amount.');
  const minimum = BigInt(rawMinimum);
  if (minimum > 9223372036854775807n) throw new AppError(400, 'invalid_amount', 'The minimum amount is too large.');
  if (minimum < 0n) throw new AppError(400, 'invalid_amount', 'Enter a minimum payment amount.');
  const connectivity = body.enabled ? await checkNetwork(body.network) : { ok: false, detail: 'Disabled.' };
  if (body.enabled && !connectivity.ok) {
    throw new AppError(409, 'verification_unavailable', 'This network cannot be enabled until transaction verification is reachable.');
  }
  return withTransaction(async (connection) => {
    let previous = null;
    if (body.replaces) {
      const rows = await exec(connection, 'SELECT * FROM receiving_wallets WHERE public_id = ? FOR UPDATE', [body.replaces]);
      if (!rows.length) throw new AppError(404, 'not_found', 'That wallet could not be found.');
      previous = rows[0];
      if (previous.replaced_by_id || previous.asset_code !== body.asset || previous.network_code !== body.network) throw new AppError(409, 'wallet_changed', 'The wallet has changed or belongs to another network. Refresh and try again.');
    }
    const publicId = uuid();
    const inserted = await exec(
      connection,
      `INSERT INTO receiving_wallets
        (public_id, asset_code, network_code, address, label, enabled, verification_available, required_confirmations, minimum_amount_minor, last_connectivity_check, configured_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? , CURRENT_TIMESTAMP(3), NULL), ?)`,
      [publicId, body.asset, body.network, String(body.address).trim(), label, body.enabled ? 1 : 0, connectivity.ok ? 1 : 0, confirmations, minimum.toString(), connectivity.ok ? 1 : 0, actor.id],
    );
    if (previous) {
      await exec(connection, 'UPDATE receiving_wallets SET enabled = 0, replaced_by_id = ? WHERE id = ?', [inserted.insertId, previous.id]);
      await exec(
        connection,
        `INSERT INTO receiving_wallet_audit (wallet_id, action, actor_user_id, before_json, after_json)
         VALUES (?, 'replaced', ?, ?, ?)`,
        [previous.id, actor.id, JSON.stringify({ address: previous.address, enabled: previous.enabled }), JSON.stringify({ replacedBy: publicId })],
      );
    }
    if (body.enabled) {
      await exec(
        connection,
        'UPDATE receiving_wallets SET enabled = 0 WHERE asset_code = ? AND network_code = ? AND id <> ? AND replaced_by_id IS NULL',
        [body.asset, body.network, inserted.insertId],
      );
    }
    const saved = (await exec(connection, 'SELECT * FROM receiving_wallets WHERE id = ?', [inserted.insertId]))[0];
    await exec(
      connection,
      `INSERT INTO receiving_wallet_audit (wallet_id, action, actor_user_id, before_json, after_json)
       VALUES (?, 'configured', ?, ?, ?)`,
      [saved.id, actor.id, previous ? JSON.stringify({ address: previous.address }) : null, JSON.stringify({ address: saved.address, enabled: saved.enabled, label: saved.label })],
    );
    await audit(connection, { actorUserId: actor.id, action: 'wallet.configure', entityType: 'receiving_wallet', entityId: publicId, metadata: { asset: body.asset, network: body.network, enabled: Boolean(body.enabled) }, ip });
    await notifyAdmins(connection, saved, previous ? 'replaced' : 'configured');
    return present({ ...saved, configured_by_name: actor.displayName || actor.display_name || null });
  });
}

async function setEnabled(actor, publicId, enabled, ip) {
  const rows = await query('SELECT * FROM receiving_wallets WHERE public_id = ? AND replaced_by_id IS NULL', [publicId]);
  if (!rows.length) throw new AppError(404, 'not_found', 'That wallet could not be found.');
  const wallet = rows[0];
  const connectivity = enabled ? await checkNetwork(wallet.network_code) : { ok: false, detail: 'Disabled.' };
  if (enabled && !connectivity.ok) {
    throw new AppError(409, 'verification_unavailable', 'This network cannot be enabled until transaction verification is reachable.');
  }
  await withTransaction(async (connection) => {
    if (enabled) {
      await exec(connection, 'UPDATE receiving_wallets SET enabled = 0 WHERE asset_code = ? AND network_code = ? AND id <> ?', [wallet.asset_code, wallet.network_code, wallet.id]);
    }
    await exec(
      connection,
      'UPDATE receiving_wallets SET enabled = ?, verification_available = ?, last_connectivity_check = IF(?, CURRENT_TIMESTAMP(3), last_connectivity_check) WHERE id = ?',
      [enabled ? 1 : 0, connectivity.ok ? 1 : 0, enabled ? 1 : 0, wallet.id],
    );
    await exec(
      connection,
      `INSERT INTO receiving_wallet_audit (wallet_id, action, actor_user_id, before_json, after_json) VALUES (?, ?, ?, ?, ?)`,
      [wallet.id, enabled ? 'enabled' : 'disabled', actor.id, JSON.stringify({ enabled: wallet.enabled }), JSON.stringify({ enabled })],
    );
    await audit(connection, { actorUserId: actor.id, action: enabled ? 'wallet.enable' : 'wallet.disable', entityType: 'receiving_wallet', entityId: publicId, ip });
    await notifyAdmins(connection, wallet, enabled ? 'enabled' : 'disabled');
  });
  return listWallets();
}

async function enabledWallet(asset, network) {
  const rows = await query(
    `SELECT * FROM receiving_wallets
     WHERE asset_code = ? AND network_code = ? AND enabled = 1 AND verification_available = 1 AND replaced_by_id IS NULL
     ORDER BY id DESC LIMIT 1`,
    [asset, network],
  );
  return rows[0] || null;
}

async function availableAssets() {
  const rows = await query(
    `SELECT asset_code, network_code FROM receiving_wallets
     WHERE enabled = 1 AND verification_available = 1 AND replaced_by_id IS NULL`,
  );
  return ASSETS.map((asset) => ({
    code: asset.code,
    name: asset.name,
    scale: asset.scale,
    networks: asset.networks.filter((network) => rows.some((row) => row.asset_code === asset.code && row.network_code === network)),
  })).filter((asset) => asset.networks.length);
}

module.exports = { listWallets, saveWallet, setEnabled, enabledWallet, availableAssets, checkNetwork, ASSETS };
