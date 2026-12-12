const { exec, query } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');

async function ensureAccount(connection, { code, name, accountType, organizationId, currency }) {
  const existing = await exec(
    connection,
    'SELECT id FROM ledger_accounts WHERE code = ? AND currency_code = ?',
    [code, currency],
  );
  if (existing.length) return existing[0].id;
  try {
    const created = await exec(
      connection,
      `INSERT INTO ledger_accounts (code, name, account_type, organization_id, currency_code)
       VALUES (?, ?, ?, ?, ?)`,
      [code, name, accountType, organizationId || null, currency],
    );
    return created.insertId;
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    const again = await exec(
      connection,
      'SELECT id FROM ledger_accounts WHERE code = ? AND currency_code = ?',
      [code, currency],
    );
    return again[0].id;
  }
}

async function post(connection, { description, referenceType, referenceId, entries }) {
  const totals = new Map();
  for (const entry of entries) {
    const amount = BigInt(entry.amountMinor);
    if (amount <= 0n) throw new AppError(500, 'ledger_amount', 'Ledger amounts must be positive.');
    const current = totals.get(entry.currency) || { debit: 0n, credit: 0n };
    current[entry.direction] += amount;
    totals.set(entry.currency, current);
  }
  for (const [currency, total] of totals) {
    if (total.debit !== total.credit) {
      throw new AppError(500, 'ledger_unbalanced', `The ledger entry for ${currency} does not balance.`);
    }
  }
  const created = await exec(
    connection,
    `INSERT INTO ledger_transactions (public_id, description, reference_type, reference_id)
     VALUES (?, ?, ?, ?)`,
    [uuid(), description, referenceType, String(referenceId)],
  );
  for (const entry of entries) {
    const accountId = await ensureAccount(connection, entry);
    await exec(
      connection,
      `INSERT INTO ledger_entries (transaction_id, account_id, direction, amount_minor, currency_code)
       VALUES (?, ?, ?, ?, ?)`,
      [created.insertId, accountId, entry.direction, entry.amountMinor.toString(), entry.currency],
    );
  }
  return created.insertId;
}

async function trialBalance() {
  return query(
    `SELECT currency_code,
            SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE 0 END) AS debits,
            SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE 0 END) AS credits
     FROM ledger_entries
     GROUP BY currency_code`,
  );
}

module.exports = { post, trialBalance, ensureAccount };
