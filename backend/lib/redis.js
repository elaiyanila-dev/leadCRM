const IORedis = require('ioredis');

let cachedConnection = null;

function getRedisUrl() {
  return String(process.env.REDIS_URL || '').trim();
}

function isRedisConfigured() {
  return Boolean(getRedisUrl());
}

function getRedisConnection() {
  if (cachedConnection) return cachedConnection;

  const url = getRedisUrl();
  if (!url) return null;

  cachedConnection = new IORedis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false
  });

  cachedConnection.on('error', (error) => {
    console.error('Redis connection error:', error.message);
  });

  return cachedConnection;
}

async function closeRedisConnection() {
  if (!cachedConnection) return;
  try {
    await cachedConnection.quit();
  } catch (_error) {
    // best-effort shutdown
  }
  cachedConnection = null;
}

module.exports = {
  closeRedisConnection,
  getRedisConnection,
  isRedisConfigured
};
