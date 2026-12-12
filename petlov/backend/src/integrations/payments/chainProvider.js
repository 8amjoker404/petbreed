const { env } = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { uuid } = require('../../utils/cryptoBox');
const { toMinor, formatMinor } = require('../../utils/money');
const { formatQuote } = require('../chain/quote');
const { tokenFor } = require('../chain/assets');
const { liveRate, fiatToUsdMinor } = require('../../services/rateService');
const { enabledWallet } = require('../../services/walletService');
const { exec } = require('../../config/db');

async function createPayment(input) {
  if (env.paymentMode === 'sandbox') {
    throw new AppError(409, 'provider_not_configured', 'Cryptocurrency payments are not available yet.');
  }
  const wallet = await enabledWallet(input.assetCode, input.networkCode);
  if (!wallet) {
    throw new AppError(409, 'provider_not_configured', 'Cryptocurrency payments are not available yet.');
  }
  let observed;
  try {
    observed = await liveRate(input.assetCode);
  } catch (error) {
    throw new AppError(503, 'rate_unavailable', 'A current exchange rate is not available. Payment cannot be started.');
  }
  const currency = input.currency || 'USD';
  const fiat = currency === 'USD'
    ? { amountMinor: input.amountMinor, scale: input.fiatScale }
    : { ...(await fiatToUsdMinor(input.amountMinor, currency, input.fiatScale)), scale: 2 };
  let quoted = formatQuote(fiat.amountMinor, fiat.scale, observed.rate, input.assetCode);
  if (quoted.minor < BigInt(wallet.minimum_amount_minor || 0)) {
    throw new AppError(409, 'amount_too_small', 'This order is below the minimum payment for that asset.');
  }
  const open = input.connection
    ? await exec(input.connection, 'SELECT crypto_amount FROM payment_quotes WHERE pay_address = ? AND status = \'open\' FOR UPDATE', [wallet.address])
    : [];
  const used = new Set(open.map((row) => formatMinor(toMinor(row.crypto_amount, quoted.scale), quoted.scale)));
  while (used.has(quoted.text)) {
    quoted = { ...quoted, minor: quoted.minor + 1n, text: formatMinor(quoted.minor + 1n, quoted.scale) };
  }
  const token = tokenFor(input.assetCode, input.networkCode);
  return {
    providerReference: `chain_${uuid()}`,
    payAddress: wallet.address,
    cryptoAmount: quoted.text,
    rate: observed.rate,
    source: observed.source,
    rateObservedAt: new Date(observed.at).toISOString(),
    walletId: wallet.id,
    contract: token ? token.contract : null,
    expiresAt: new Date(Date.now() + env.quoteTtl * 1000).toISOString(),
    checkoutUrl: null,
    providerFeeMinor: '0',
    settlementCurrency: 'USD',
    settlementAmountMinor: fiat.amountMinor.toString(),
  };
}

function convertCurrency({ amountMinor, from }) {
  return { amountMinor, rate: '1', source: 'order', currency: from };
}

function getSupportedAssets() {
  return [];
}

module.exports = {
  code: 'chain',
  quoteCurrency: 'USD',
  createPayment,
  convertCurrency,
  getSupportedAssets,
  getPaymentStatus() {
    throw new AppError(409, 'provider_not_configured', 'Payment status comes from blockchain verification.');
  },
  verifyWebhook() {
    throw new AppError(409, 'provider_not_configured', 'This payment is verified on the blockchain.');
  },
  createRefund() {
    return { providerReference: null, status: 'provider_unavailable' };
  },
  getRefundStatus(reference) {
    return { providerReference: reference, status: 'provider_unavailable' };
  },
};
