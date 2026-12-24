// In-memory sliding-window rate limiter keyed by client IP (used for login, sign-up,
// OTP and other unauthenticated endpoints to slow down brute-force attempts).
// Per-user report limits (NFR-08) are enforced from the database instead, see routes/reports.js.
import { HttpError } from './validate.js';

export function ipRateLimit({ windowMs, max, message }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, list] of hits) {
      const kept = list.filter((t) => t > cutoff);
      if (kept.length) hits.set(key, kept); else hits.delete(key);
    }
  }, windowMs);
  timer.unref();
  return (req, res, next) => {
    if (process.env.DISABLE_IP_RATE_LIMIT === 'true') return next();
    const key = req.ip || 'unknown';
    const cutoff = Date.now() - windowMs;
    const list = (hits.get(key) || []).filter((t) => t > cutoff);
    if (list.length >= max) {
      res.set('Retry-After', String(Math.ceil((list[0] + windowMs - Date.now()) / 1000)));
      return next(new HttpError(429, message || 'Too many attempts. Please wait a few minutes and try again.'));
    }
    list.push(Date.now());
    hits.set(key, list);
    next();
  };
}
