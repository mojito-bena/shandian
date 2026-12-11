import { getClientIp } from '../utils/security.js';

const buckets = new Map();

// Periodic cleanup of expired rate-limit entries
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}, 60_000).unref();

export function createRateLimiter({
  name,
  windowMs = 15 * 60 * 1000,
  max = 20,
  keyFn = null,
  message = '请求过于频繁，请稍后再试'
}) {
  return (req, res, next) => {
    const now = Date.now();
    const keyPart = keyFn ? keyFn(req) : getClientIp(req);
    const bucketKey = `${name}:${keyPart}`;
    let entry = buckets.get(bucketKey);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(bucketKey, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retrySec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: `${message}（约 ${Math.max(1, Math.ceil(retrySec / 60))} 分钟后重试）`
      });
    }

    next();
  };
}
