const crypto = require('crypto');
const { env } = require('../config/env');

function randomToken(bytes) {
  return crypto.randomBytes(bytes || 32).toString('base64url');
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function hmacSha256(secret, value) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function uuid() {
  return crypto.randomUUID();
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function encryptionKey() {
  return crypto.createHash('sha256').update(env.jwtAccessSecret).digest();
}

function encryptString(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, data]);
}

function decryptString(payload) {
  const buffer = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const data = buffer.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

function randomDigits(length) {
  const max = 10 ** length;
  return String(crypto.randomInt(0, max)).padStart(length, '0');
}

module.exports = {
  randomToken,
  sha256,
  hmacSha256,
  uuid,
  timingSafeEqual,
  encryptString,
  decryptString,
  randomDigits,
};
