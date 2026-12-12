const { AppError } = require('./errors');

function toMinor(amount, scale) {
  const text = String(amount).trim();
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const parts = unsigned.split('.');
  if (parts.length > 2 || !/^\d+$/.test(parts[0] || '')) {
    throw new AppError(400, 'invalid_amount', 'Enter a valid amount.');
  }
  const fraction = parts[1] || '';
  if (fraction && !/^\d+$/.test(fraction)) {
    throw new AppError(400, 'invalid_amount', 'Enter a valid amount.');
  }
  if (fraction.length > scale && /[1-9]/.test(fraction.slice(scale))) {
    throw new AppError(400, 'amount_precision', 'That amount uses more precision than this currency allows.');
  }
  const digits = `${parts[0]}${fraction.padEnd(scale, '0').slice(0, scale)}`;
  const value = BigInt(digits || '0');
  return negative ? -value : value;
}

function formatMinor(amount, scale) {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount).toString().padStart(scale + 1, '0');
  if (scale === 0) return `${negative ? '-' : ''}${digits}`;
  const whole = digits.slice(0, -scale);
  const fraction = digits.slice(-scale);
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

function applyBps(amount, bps) {
  return (BigInt(amount) * BigInt(bps)) / 10000n;
}

function decimalToMinor(amount, scale) {
  return toMinor(amount, scale);
}

module.exports = { toMinor, formatMinor, applyBps, decimalToMinor };
