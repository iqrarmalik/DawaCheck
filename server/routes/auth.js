// Registration, email OTP verification, login/logout and password reset (FR-08).
import { Router } from 'express';
import { q, col, nowIso } from '../db/index.js';
import { config } from '../config.js';
import { ah } from '../lib/http.js';
import { validate, HttpError, CITIES, passwordRule, phoneRule, normalizePhone } from '../lib/validate.js';
import { hashPassword, checkPassword, dummyPasswordCheck, newOtp, sha256, safeEqualHex } from '../lib/security.js';
import { sendEmail, emailTemplates } from '../lib/mailer.js';
import { createSession, destroySession, publicUser } from '../lib/auth.js';
import { ipRateLimit } from '../lib/rateLimit.js';

const router = Router();
const OTP_MINUTES = 15;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;

const authLimiter = ipRateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: 'Too many attempts from this device. Please wait 15 minutes.' });
const otpHash = (userId, code) => sha256(`${userId}:${code}`);

async function issueCode(user, purpose) {
  const last = await q.one('otp_codes', { user_id: user.id, purpose }, { sort: { id: -1 }, projection: { created_at: 1 } });
  if (last && Date.now() - Date.parse(last.created_at) < RESEND_SECONDS * 1000) {
    throw new HttpError(429, `Please wait ${RESEND_SECONDS} seconds before requesting another code.`);
  }
  const code = newOtp();
  await q.updateMany('otp_codes', { user_id: user.id, purpose, used_at: null }, { $set: { used_at: nowIso() } });
  await q.insert('otp_codes', {
    user_id: user.id, purpose, code_hash: otpHash(user.id, code), attempts: 0, used_at: null,
    expires_at: new Date(Date.now() + OTP_MINUTES * 60000).toISOString()
  });
  const mail = emailTemplates.otp(user.name, code, purpose);
  await sendEmail({ to: user.email, subject: mail.subject, text: mail.text, kind: 'otp' });
  return config.exposeDevCodes ? { devCode: code } : {};
}

async function consumeCode(user, purpose, code) {
  const row = await q.one('otp_codes', { user_id: user.id, purpose, used_at: null }, { sort: { id: -1 } });
  if (!row || Date.parse(row.expires_at) < Date.now()) throw new HttpError(400, 'This code has expired. Request a new one.', { code: 'Code expired.' });
  if (row.attempts >= OTP_MAX_ATTEMPTS) throw new HttpError(429, 'Too many wrong attempts. Request a new code.', { code: 'Too many attempts.' });
  if (!safeEqualHex(row.code_hash, otpHash(user.id, code))) {
    await q.update('otp_codes', { id: row.id }, { $inc: { attempts: 1 } });
    throw new HttpError(400, 'That code is not correct.', { code: 'Incorrect code.' });
  }
  await q.update('otp_codes', { id: row.id }, { $set: { used_at: nowIso() } });
}

const codeRule = { type: 'string', required: true, pattern: /^\d{6}$/, patternMessage: 'Enter the 6-digit code.', label: 'Code' };

router.get('/me', ah(async (req, res) => res.json({ user: await publicUser(req.user) })));

router.post('/register', authLimiter, ah(async (req, res) => {
  const data = validate(req.body, {
    name: { type: 'string', required: true, min: 2, max: 70, label: 'Name' },
    email: { type: 'email', required: true, label: 'Email' },
    phone: phoneRule,
    city: { type: 'string', required: true, oneOf: CITIES, label: 'City' },
    password: passwordRule,
    lang: { type: 'string', oneOf: ['en', 'ur'], default: 'en' }
  });
  const existing = await q.one('users', { email: data.email });
  if (existing?.email_verified) throw new HttpError(409, 'An account with this email already exists. Sign in instead.', { email: 'Email already registered.' });
  data.phone = normalizePhone(data.phone);
  if (data.phone && await q.exists('users', { phone: data.phone, email_verified: true, email: { $ne: data.email } })) {
    throw new HttpError(409, 'This phone number is already used by another account.', { phone: 'Phone number already registered.' });
  }
  const hash = await hashPassword(data.password);
  let user;
  if (existing) {
    // Unverified sign-up attempt for the same email: refresh details and send a new code.
    await q.update('users', { id: existing.id }, { $set: { name: data.name, phone: data.phone || null, city: data.city, password_hash: hash, lang: data.lang } });
    user = { ...existing, name: data.name };
  } else {
    try {
      user = await q.insert('users', {
        name: data.name, email: data.email, phone: data.phone || null, city: data.city, password_hash: hash,
        role: 'user', pharmacy_id: null, email_verified: false, suspended: false, lang: data.lang, is_sample: false
      });
    } catch (err) {
      // Two sign-ups for the same email at the same moment: the unique index keeps only one.
      if (err.code === 11000) throw new HttpError(409, 'An account with this email already exists. Sign in instead.', { email: 'Email already registered.' });
      throw err;
    }
  }
  const extra = await issueCode(user, 'verify');
  res.status(201).json({ message: `We sent a 6-digit code to ${data.email}.`, email: data.email, ...extra });
}));

router.post('/verify', authLimiter, ah(async (req, res) => {
  const data = validate(req.body, { email: { type: 'email', required: true }, code: codeRule });
  const user = await q.one('users', { email: data.email });
  if (!user) throw new HttpError(400, 'That code is not correct.', { code: 'Incorrect code.' });
  if (user.email_verified) throw new HttpError(400, 'This email is already verified. Please sign in.');
  await consumeCode(user, 'verify', data.code);
  await q.update('users', { id: user.id }, { $set: { email_verified: true } });
  await createSession(res, user.id);
  res.json({ user: await publicUser({ ...user, email_verified: true }), message: 'Email verified. Welcome to DawaCheck!' });
}));

router.post('/resend', authLimiter, ah(async (req, res) => {
  const data = validate(req.body, { email: { type: 'email', required: true }, purpose: { type: 'string', required: true, oneOf: ['verify', 'reset'] } });
  const user = await q.one('users', { email: data.email });
  let extra = {};
  if (user && !user.suspended && (data.purpose === 'reset' || !user.email_verified)) extra = await issueCode(user, data.purpose);
  res.json({ message: 'If the account exists, a new code has been sent.', ...extra });
}));

router.post('/login', authLimiter, ah(async (req, res) => {
  // FR-08: sign in with either the email address or the phone number on the account.
  const byPhone = typeof req.body?.email === 'string' && !req.body.email.includes('@') && /^[+0-9\s-]+$/.test(req.body.email.trim());
  const data = validate(req.body, {
    email: byPhone ? { ...phoneRule, required: true, label: 'Email or phone' } : { type: 'email', required: true, label: 'Email or phone' },
    password: { type: 'string', required: true, max: 72, label: 'Password' }
  });
  const user = byPhone
    ? await q.one('users', { phone: normalizePhone(data.email) }, { sort: { email_verified: -1, id: 1 } })
    : await q.one('users', { email: data.email });
  const ok = user ? await checkPassword(data.password, user.password_hash) : await dummyPasswordCheck(data.password);
  if (!ok) throw new HttpError(401, 'Incorrect email, phone or password.');
  if (user.suspended) throw new HttpError(403, 'This account has been suspended. Contact the DawaCheck team.');
  if (!user.email_verified) {
    let extra = {};
    try { extra = await issueCode(user, 'verify'); } catch (err) { if (err.status !== 429) throw err; }
    return res.status(403).json({ error: 'Please verify your email first. We sent you a new code.', needsVerification: true, email: user.email, ...extra });
  }
  await createSession(res, user.id);
  res.json({ user: await publicUser(user) });
}));

router.post('/logout', ah(async (req, res) => {
  await destroySession(req, res);
  res.json({ message: 'Signed out.' });
}));

router.post('/forgot', authLimiter, ah(async (req, res) => {
  const data = validate(req.body, { email: { type: 'email', required: true, label: 'Email' } });
  const user = await q.one('users', { email: data.email });
  let extra = {};
  if (user && !user.suspended) extra = await issueCode(user, 'reset');
  // Same reply whether or not the email exists, so accounts cannot be discovered.
  res.json({ message: 'If an account exists for this email, a reset code has been sent.', ...extra });
}));

router.post('/reset', authLimiter, ah(async (req, res) => {
  const data = validate(req.body, { email: { type: 'email', required: true }, code: codeRule, password: passwordRule });
  const user = await q.one('users', { email: data.email });
  if (!user || user.suspended) throw new HttpError(400, 'That code is not correct.', { code: 'Incorrect code.' });
  await consumeCode(user, 'reset', data.code);
  const hash = await hashPassword(data.password);
  await q.update('users', { id: user.id }, { $set: { password_hash: hash, email_verified: true } });
  await col('sessions').deleteMany({ user_id: user.id }); // sign out every other device
  await createSession(res, user.id);
  res.json({ user: await publicUser({ ...user, email_verified: true }), message: 'Password updated.' });
}));

export default router;
