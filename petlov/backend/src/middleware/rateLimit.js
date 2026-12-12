const { getRedis } = require('../config/redis');
const { AppError } = require('../utils/errors');

const memory = new Map();

function clientKey(req) {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function memoryHit(key, limit, windowMs) {
  const now = Date.now();
  const current = memory.get(key);
  if (!current || current.reset < now) {
    memory.set(key, { count: 1, reset: now + windowMs });
    return false;
  }
  current.count += 1;
  return current.count > limit;
}

function rateLimit({ name, limit, windowMs }) {
  return async function limitRequests(req, res, next) {
    const key = `rl:${name}:${clientKey(req)}`;
    try {
      const redis = getRedis();
      if (redis) {
        const count = await redis.incr(key);
        if (count === 1) await redis.pexpire(key, windowMs);
        if (count > limit) {
          next(new AppError(429, 'rate_limited', 'Too many attempts. Please wait and try again.'));
          return;
        }
        next();
        return;
      }
    } catch (error) {
      if (memoryHit(key, limit, windowMs)) {
        next(new AppError(429, 'rate_limited', 'Too many attempts. Please wait and try again.'));
        return;
      }
      next();
      return;
    }
    if (memoryHit(key, limit, windowMs)) {
      next(new AppError(429, 'rate_limited', 'Too many attempts. Please wait and try again.'));
      return;
    }
    next();
  };
}

module.exports = { rateLimit };
