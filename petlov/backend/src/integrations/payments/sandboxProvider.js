const { env } = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { hmacSha256, timingSafeEqual, uuid } = require('../../utils/cryptoBox');
const { toMinor, formatMinor } = require('../../utils/money');

const SANDBOX_RATES_USD = {
  BTC: '60000',
  ETH: '3000',
  USDT: '1',
  USDC: '1',
  SOL: '150',
  BNB: '600',
};

const ASSETS = [
  { code: 'BTC', name: 'Bitcoin', scale: 8, networks: ['bitcoin'] },
  { code: 'ETH', name: 'Ether', scale: 18, networks: ['ethereum'] },
  { code: 'USDT', name: 'Tether', scale: 6, networks: ['ethereum'] },
  { code: 'USDC', name: 'USD Coin', scale: 6, networks: ['ethereum'] },
  { code: 'SOL', name: 'Solana', scale: 9, networks: ['solana'] },
  { code: 'BNB', name: 'BNB', scale: 18, networks: ['bnb'] },
];

function assertSandbox() {
  if (env.paymentMode !== 'sandbox') {
    throw new AppError(409, 'provider_not_configured', 'No live cryptocurrency provider is configured for Loving Hearts Pet.');
  }
  if (!env.sandboxWebhookSecret) {
    throw new AppError(503, 'webhook_not_configured', 'Sandbox payment verification is not configured.');
  }
}

function quoteCrypto(fiatMinor, fiatScale, assetCode) {
  const rateText = SANDBOX_RATES_USD[assetCode];
  if (!rateText) throw new AppError(400, 'asset_unavailable', 'That asset is not available.');
  const asset = ASSETS.find((item) => item.code === assetCode);
  const rateMinor = toMinor(rateText, 8);
  const exponent = BigInt(asset.scale + 8 - fiatScale);
  const numerator = BigInt(fiatMinor) * (10n ** exponent);
  const quotient = numerator / rateMinor;
  const cryptoMinor = numerator % rateMinor === 0n ? quotient : quotient + 1n;
  return {
    rate: rateText,
    cryptoAmount: formatMinor(cryptoMinor, asset.scale),
    cryptoMinor,
    scale: asset.scale,
    source: 'sandbox',
  };
}

function convertCurrency({ amountMinor, from, to }) {
  assertSandbox();
  if (from === to) return { amountMinor, rate: '1', source: 'identity', currency: to };
  throw new AppError(409, 'currency_unavailable', 'Sandbox cryptocurrency quotes are currently available for USD orders.');
}

function createPayment(input) {
  assertSandbox();
  const asset = ASSETS.find((item) => item.code === input.assetCode);
  if (!asset || !asset.networks.includes(input.networkCode)) {
    throw new AppError(400, 'asset_unavailable', 'That asset or network is not enabled.');
  }
  const quoted = quoteCrypto(input.amountMinor, input.fiatScale, input.assetCode);
  return {
    providerReference: `sandbox_${uuid()}`,
    payAddress: `sandbox:${input.assetCode}:${input.networkCode}:${input.intentPublicId}`,
    cryptoAmount: quoted.cryptoAmount,
    rate: quoted.rate,
    source: quoted.source,
    expiresAt: new Date(Date.now() + env.quoteTtl * 1000).toISOString(),
    checkoutUrl: null,
    providerFeeMinor: '0',
    settlementCurrency: 'USD',
    settlementAmountMinor: String(input.amountMinor),
  };
}

function getSupportedAssets() {
  if (env.paymentMode !== 'sandbox') return [];
  return ASSETS.map((asset) => ({
    code: asset.code,
    name: asset.name,
    scale: asset.scale,
    networks: asset.networks,
  }));
}

function verifyWebhook(rawBody, signature) {
  assertSandbox();
  const raw = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  const expected = hmacSha256(env.sandboxWebhookSecret, raw);
  if (!timingSafeEqual(expected, String(signature || ''))) {
    throw new AppError(401, 'invalid_webhook', 'The payment notification could not be verified.');
  }
  let event;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch (error) {
    throw new AppError(400, 'invalid_webhook', 'The payment notification could not be read.');
  }
  if (!event.id || !event.intentId || event.cryptoAmount == null) {
    throw new AppError(400, 'invalid_webhook', 'The payment notification is incomplete.');
  }
  return event;
}

function signWebhook(payload) {
  const raw = Buffer.from(JSON.stringify(payload));
  return { raw, signature: hmacSha256(env.sandboxWebhookSecret, raw) };
}

function getPaymentStatus() {
  assertSandbox();
  return { source: 'sandbox', note: 'Status is taken from verified provider notifications.' };
}

function createRefund() {
  assertSandbox();
  return {
    providerReference: `sandbox_refund_${uuid()}`,
    status: 'submitted',
  };
}

function getRefundStatus(reference) {
  assertSandbox();
  return { providerReference: reference, status: 'submitted' };
}

module.exports = {
  code: 'sandbox',
  quoteCurrency: 'USD',
  ASSETS,
  createPayment,
  convertCurrency,
  getPaymentStatus,
  verifyWebhook,
  getSupportedAssets,
  getExchangeQuote: quoteCrypto,
  createRefund,
  getRefundStatus,
  signWebhook,
};
