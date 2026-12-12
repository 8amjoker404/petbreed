/**
 * Adapter for a hosted checkout provider.
 *
 * Live payments stay closed until every credential below is present and
 * PAYMENT_MODE is set to live. This module never invents a successful charge.
 *
 * Still required before a named provider can take a payment:
 * - LIVE_PAYMENT_PROVIDER: the provider code stored on payment intents
 * - LIVE_PAYMENT_API_KEY: secret used to create a hosted checkout
 * - LIVE_PAYMENT_WEBHOOK_SECRET: secret used to authenticate provider notifications
 * - LIVE_PAYMENT_MERCHANT_ID: the merchant or account that receives settlement
 * - A provider-specific implementation of createCheckout, verifyNotification,
 *   fetchPayment, and createRefund that calls that provider's API
 * - A conversion rate source if the order currency differs from the settlement currency
 * - The provider's processing-fee schedule, recorded from the provider response
 */
const { env } = require('../../config/env');
const { AppError } = require('../../utils/errors');

const REQUIRED = [
  ['LIVE_PAYMENT_PROVIDER', () => env.livePaymentProvider],
  ['LIVE_PAYMENT_API_KEY', () => env.livePaymentApiKey],
  ['LIVE_PAYMENT_WEBHOOK_SECRET', () => env.livePaymentWebhookSecret],
  ['LIVE_PAYMENT_MERCHANT_ID', () => env.livePaymentMerchantId],
];

function missingCredentials() {
  return REQUIRED.filter(([, read]) => !read()).map(([name]) => name);
}

function refuse(action) {
  const missing = missingCredentials();
  throw new AppError(
    409,
    'provider_not_configured',
    missing.length
      ? `Live ${action} is not available. Still required: ${missing.join(', ')}.`
      : `Live ${action} has credentials, but the provider-specific API calls are not implemented.`,
  );
}

const hosted = {
  code: 'hosted',
  quoteCurrency: 'USD',
  missingCredentials,
  createPayment() {
    refuse('checkout');
  },
  convertCurrency() {
    refuse('currency conversion');
  },
  getPaymentStatus() {
    refuse('payment verification');
  },
  verifyWebhook() {
    refuse('webhook verification');
  },
  createRefund() {
    refuse('refund');
  },
  getRefundStatus() {
    refuse('refund status');
  },
  getSupportedAssets() {
    return [];
  },
};

module.exports = hosted;
