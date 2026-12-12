const Redis = require('ioredis');
const logger = require('../utils/logger');
const { env } = require('./env');

let client = null;
let unavailable = false;

function getRedis() {
  if (!env.redisUrl || unavailable) return null;
  if (!client) {
    client = new Redis(env.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 1000,
    });
    client.on('error', (error) => {
      unavailable = true;
      logger.warn('Redis unavailable; continuing without cache', { error: error.message });
    });
  }
  return client;
}

module.exports = { getRedis };
