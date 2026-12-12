const { env } = require('../config/env');
const { AppError } = require('../utils/errors');

async function verifyTurnstile(token, ip) {
  // Standby when unset: match service-status "not required". Only block if explicitly required.
  if (!env.turnstileSecret) {
    if (env.turnstileRequired) {
      throw new AppError(503, 'turnstile_not_configured', 'Account protection is not available right now. Please try again later.');
    }
    return { skipped: true };
  }
  if (!token) {
    throw new AppError(400, 'turnstile_required', 'Complete the security check and try again.');
  }
  const body = new URLSearchParams({
    secret: env.turnstileSecret,
    response: token,
  });
  if (ip) body.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const result = await response.json();
  if (!result.success) {
    throw new AppError(400, 'turnstile_failed', 'The security check did not pass. Please try again.');
  }
  return { skipped: false };
}

module.exports = { verifyTurnstile };
