const path = require('path');
const dotenv = require('dotenv');

// Prefer backend/.env over inherited process env (e.g. corrupted systemd $ expansion),
// but keep harness overrides that tests set before the app loads.
const preserveKeys = ['NODE_ENV', 'DATABASE_URL'];
const preserved = Object.fromEntries(
  preserveKeys.filter((key) => process.env[key] != null).map((key) => [key, process.env[key]]),
);
dotenv.config({ path: path.join(__dirname, '../../.env'), override: true });
Object.assign(process.env, preserved);

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV || 'development';

const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: Number(process.env.PORT || 8077),
  trustProxy: process.env.TRUST_PROXY === 'true',
  databaseUrl: required('DATABASE_URL'),
  redisUrl: process.env.REDIS_URL || '',
  appUrl: process.env.APP_URL || 'http://127.0.0.1:5177',
  apiPublicUrl: process.env.API_PUBLIC_URL || 'http://127.0.0.1:8077',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://127.0.0.1:5177')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET'),
  accessTtl: Number(process.env.ACCESS_TOKEN_TTL_SECONDS || 900),
  refreshTtl: Number(process.env.REFRESH_TOKEN_TTL_SECONDS || 1209600),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 1025),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || 'Loving Hearts Pet <noreply@example.com>',
  },
  turnstileSecret: process.env.TURNSTILE_SECRET_KEY || '',
  turnstileRequired: process.env.TURNSTILE_REQUIRED === 'true',
  paymentMode: process.env.PAYMENT_MODE || 'sandbox',
  sandboxWebhookSecret: process.env.SANDBOX_WEBHOOK_SECRET || '',
  livePaymentProvider: process.env.LIVE_PAYMENT_PROVIDER || '',
  livePaymentApiKey: process.env.LIVE_PAYMENT_API_KEY || '',
  livePaymentWebhookSecret: process.env.LIVE_PAYMENT_WEBHOOK_SECRET || '',
  livePaymentMerchantId: process.env.LIVE_PAYMENT_MERCHANT_ID || '',
  quoteTtl: Number(process.env.PAYMENT_QUOTE_TTL_SECONDS || 900),
  storageDriver: process.env.STORAGE_DRIVER || 'local',
  localUploadDir: process.env.LOCAL_UPLOAD_DIR || 'uploads',
  r2: {
    accountId: process.env.R2_ACCOUNT_ID || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    bucket: process.env.R2_BUCKET || '',
    publicBaseUrl: process.env.R2_PUBLIC_BASE_URL || '',
  },
  ai: {
    baseUrl: process.env.AI_BASE_URL || '',
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || '',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 8000),
    dailyLimit: Number(process.env.AI_DAILY_REQUEST_LIMIT || 100),
  },
  clamav: {
    host: process.env.CLAMAV_HOST || '',
    port: Number(process.env.CLAMAV_PORT || 3310),
  },
  webauthn: {
    rpId: process.env.WEBAUTHN_RP_ID || 'localhost',
    rpName: process.env.WEBAUTHN_RP_NAME || 'Loving Hearts Pet',
    origin: process.env.WEBAUTHN_ORIGIN || 'http://127.0.0.1:5177',
  },
  animalSalesMode: process.env.ANIMAL_SALES_MODE || 'sandbox',
  reservationTtlSeconds: Number(process.env.RESERVATION_TTL_SECONDS || 900),
};

if (env.isProduction && env.paymentMode === 'sandbox') {
  env.animalSalesMode = 'disabled';
}

if (!['sandbox', 'live', 'disabled'].includes(env.paymentMode)) {
  throw new Error('PAYMENT_MODE must be sandbox, live, or disabled');
}

if (!['sandbox', 'live', 'disabled'].includes(env.animalSalesMode)) {
  throw new Error('ANIMAL_SALES_MODE must be sandbox, live, or disabled');
}

if (env.isProduction) {
  const problems = [];
  if (!env.trustProxy) problems.push('TRUST_PROXY must be true behind Caddy');
  if (!/^https:\/\//.test(env.appUrl)) problems.push('APP_URL must be https');
  if (!/^https:\/\//.test(env.apiPublicUrl)) problems.push('API_PUBLIC_URL must be https');
  if (!/^https:\/\//.test(env.corsOrigin)) problems.push('CORS_ORIGIN must be https');
  if (!env.smtp.host || !env.smtp.user || !env.smtp.password) problems.push('SMTP_HOST, SMTP_USER, and SMTP_PASSWORD are required');
  if (!env.smtp.secure || env.smtp.port !== 465) problems.push('SMTP must use port 465 with SMTP_SECURE=true');
  if (!env.webauthn.rpId || env.webauthn.rpId === 'localhost') problems.push('WEBAUTHN_RP_ID must be the public domain');
  if (!/^https:\/\//.test(env.webauthn.origin)) problems.push('WEBAUTHN_ORIGIN must be https');
  if (env.jwtAccessSecret.length < 32 || env.jwtRefreshSecret.length < 32) problems.push('JWT secrets must be at least 32 characters');
  if (problems.length) {
    throw new Error(`Production env invalid: ${problems.join('; ')}`);
  }
}

module.exports = { env };
