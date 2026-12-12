const crypto = require('crypto');
const { env } = require('../config/env');
const { AppError } = require('./errors');
const { timingSafeEqual } = require('./cryptoBox');

function sign(payload, secret, ttlSeconds) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  })).toString('base64url');
  const data = `${header}.${body}`;
  const signature = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${signature}`;
}

function verify(token, secret) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new AppError(401, 'invalid_token', 'Sign in again to continue.');
  }
  const signature = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  if (!timingSafeEqual(signature, parts[2])) {
    throw new AppError(401, 'invalid_token', 'Sign in again to continue.');
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch (error) {
    throw new AppError(401, 'invalid_token', 'Sign in again to continue.');
  }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
    throw new AppError(401, 'expired_token', 'Sign in again to continue.');
  }
  return payload;
}

function signAccess(payload) {
  return sign(payload, env.jwtAccessSecret, env.accessTtl);
}

function verifyAccess(token) {
  return verify(token, env.jwtAccessSecret);
}

function signMfa(userId, portal='customer') {
  return sign({ sub: userId, purpose: 'mfa', portal }, env.jwtAccessSecret, 300);
}

module.exports = { signAccess, verifyAccess, signMfa };
