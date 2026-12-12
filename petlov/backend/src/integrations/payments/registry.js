const sandbox = require('./sandboxProvider');
const hosted = require('./hostedProvider');
const chain = require('./chainProvider');
const { AppError } = require('../../utils/errors');
const { env } = require('../../config/env');

function missingLiveCredentials() {
  return hosted.missingCredentials();
}

function getProvider(code) {
  if (code === 'sandbox' && env.paymentMode === 'sandbox') return sandbox;
  if (code === 'chain' && env.paymentMode === 'live') return chain;
  if (code && code === env.livePaymentProvider && env.paymentMode === 'live' && missingLiveCredentials().length === 0) {
    return hosted;
  }
  const missing = missingLiveCredentials();
  throw new AppError(
    409,
    'provider_not_configured',
    missing.length
      ? `That payment provider is not available. Still required: ${missing.join(', ')}.`
      : 'That payment provider is not available. The provider-specific API calls are not implemented.',
  );
}

function resolveProviderCode(method) {
  if (method.kind === 'crypto') {
    if (env.paymentMode === 'sandbox') return 'sandbox';
    if (env.paymentMode === 'live') return 'chain';
    if (env.paymentMode === 'disabled') {
      throw new AppError(409, 'provider_not_configured', 'Payments are disabled.');
    }
    const missing = missingLiveCredentials();
    if (missing.length || !env.livePaymentProvider) {
      throw new AppError(409, 'provider_not_configured', `Live payments are not configured. Still required: ${missing.join(', ') || 'LIVE_PAYMENT_PROVIDER'}.`);
    }
    return env.livePaymentProvider;
  }
  throw new AppError(409, 'provider_not_configured', 'Only the sandbox cryptocurrency provider is configured.');
}

module.exports = { getProvider, resolveProviderCode, missingLiveCredentials };
