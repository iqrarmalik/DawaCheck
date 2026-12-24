// Session handling and role-based access control (NFR-11).
// The session id lives in an HttpOnly cookie (not readable by JavaScript, so XSS cannot
// steal it); only its SHA-256 hash is stored in the database.
import { q, col } from '../db/index.js';
import { config } from '../config.js';
import { sha256, newSessionToken } from './security.js';
import { HttpError } from './validate.js';

export const COOKIE = 'dc_session';

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export async function createSession(res, userId) {
  const token = newSessionToken();
  const expires = new Date(Date.now() + config.sessionDays * 86400000);
  // expires_at is a real Date so MongoDB's TTL index deletes expired sessions automatically.
  await col('sessions').insertOne({ token_hash: sha256(token), user_id: userId, created_at: new Date(), expires_at: expires });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    expires,
    path: '/'
  });
}

export async function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) await col('sessions').deleteOne({ token_hash: sha256(token) });
  res.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: config.isProduction });
}

/** Attaches req.user when a valid session cookie is present. */
export async function loadUser(req, _res, next) {
  try {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    req.user = null;
    if (token) {
      const session = await col('sessions').findOne({ token_hash: sha256(token), expires_at: { $gt: new Date() } });
      if (session) {
        const user = await q.one('users', { id: session.user_id }, {
          projection: { id: 1, name: 1, email: 1, phone: 1, city: 1, role: 1, pharmacy_id: 1, email_verified: 1, suspended: 1, lang: 1 }
        });
        if (user && !user.suspended) req.user = user;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue.'));
  if (!req.user.email_verified) return next(new HttpError(403, 'Please verify your email address first.'));
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue.'));
  if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have permission to do that.'));
  next();
};

export async function publicUser(u) {
  if (!u) return null;
  const pharmacy = u.pharmacy_id ? await q.one('pharmacies', { id: u.pharmacy_id }, { projection: { id: 1, name: 1, area: 1, city: 1 } }) : null;
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone || '', city: u.city, role: u.role,
    emailVerified: Boolean(u.email_verified), lang: u.lang, pharmacy
  };
}
