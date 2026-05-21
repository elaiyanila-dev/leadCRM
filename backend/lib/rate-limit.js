const { getRedisConnection } = require('./redis');

function getClientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || req.socket?.remoteAddress || 'unknown';
}

async function consumeRateLimit({ key, max, windowSeconds }) {
  const redis = getRedisConnection();
  if (!redis) {
    return { blocked: false, count: 0, remaining: max, retryAfter: 0 };
  }

  try {
    const pipeline = redis.multi();
    pipeline.incr(key);
    pipeline.ttl(key);
    const results = await pipeline.exec();
    const count = Number(results?.[0]?.[1] ?? 0);
    let ttl = Number(results?.[1]?.[1] ?? -1);

    if (count === 1 || ttl < 0) {
      await redis.expire(key, windowSeconds);
      ttl = windowSeconds;
    }

    if (count > max) {
      return { blocked: true, count, remaining: 0, retryAfter: ttl };
    }

    return { blocked: false, count, remaining: Math.max(0, max - count), retryAfter: ttl };
  } catch (error) {
    console.error('Rate limit check failed (failing open):', error.message);
    return { blocked: false, count: 0, remaining: max, retryAfter: 0 };
  }
}

async function resetRateLimit(key) {
  const redis = getRedisConnection();
  if (!redis) return;
  try { await redis.del(key); } catch (_e) { /* ignore */ }
}

function rateLimitKey({ prefix, identifier }) {
  return `rl:${prefix}:${String(identifier || 'unknown').toLowerCase()}`;
}

function createRateLimitMiddleware({ prefix, max, windowSeconds, message }) {
  return async (req, res, next) => {
    const ip = getClientIp(req);
    const key = rateLimitKey({ prefix, identifier: ip });

    const result = await consumeRateLimit({ key, max, windowSeconds });

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (result.blocked) {
      res.setHeader('Retry-After', String(result.retryAfter));
      return res.status(429).json({
        error: message || `Too many requests. Try again in ${result.retryAfter} seconds.`,
        retryAfter: result.retryAfter
      });
    }

    req.rateLimit = { ...result, key };
    next();
  };
}

module.exports = {
  consumeRateLimit,
  createRateLimitMiddleware,
  getClientIp,
  rateLimitKey,
  resetRateLimit
};
