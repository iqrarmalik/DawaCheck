// Test helpers: every test file runs in its own process with its own temporary MongoDB
// database (dawacheck_test_<random>) on the MongoDB server from MONGODB_URI (default: this
// computer). The database is dropped again when the tests finish.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const dir = mkdtempSync(join(tmpdir(), 'dawacheck-test-'));
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_DB: `dawacheck_test_${randomBytes(4).toString('hex')}`,
  UPLOAD_DIR: join(dir, 'uploads'),
  BACKUP_DIR: join(dir, 'backups'),
  DISABLE_IP_RATE_LIMIT: 'true',
  SEED_SAMPLE_ACTIVITY: 'false',
  BCRYPT_ROUNDS: '4',
  SMTP_HOST: ''
});

const { createApp } = await import('../server/app.js');
const { seedIfEmpty } = await import('../scripts/seed-data.mjs');
const db = await import('../server/db/index.js');
const { hashPassword } = await import('../server/lib/security.js');
const { config } = await import('../server/config.js');

/** Direct database access for assertions: q.one / q.many / q.count / q.update ..., and col(name). */
export const { q, col } = db;
export const tempDir = dir;

/** Connects to MongoDB, seeds the test database and starts the real Express app on a random port. */
export async function startServer() {
  try {
    await db.connectDb();
  } catch (err) {
    throw new Error(`The API tests need a running MongoDB server (${config.mongoUri}). Start MongoDB and run "npm test" again. (${err.message})`);
  }
  await seedIfEmpty();
  const app = createApp();
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    async close() {
      await new Promise((r) => server.close(r));
      await db.getDb().dropDatabase();
      await db.closeDb();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

/** A minimal browser-like client: keeps the session cookie and sends the CSRF header. */
export function client(base) {
  let cookie = '';
  async function call(method, path, { body, form, headers = {}, csrf = true } = {}) {
    const h = { ...headers };
    if (csrf) h['X-Requested-With'] = 'DawaCheck';
    if (cookie) h.Cookie = cookie;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + path, { method, headers: h, body: payload, redirect: 'manual' });
    const set = res.headers.get('set-cookie');
    if (set) { const m = set.match(/dc_session=([^;]*)/); if (m) cookie = m[1] ? `dc_session=${m[1]}` : ''; }
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  }
  return {
    get: (p, o) => call('GET', p, o), post: (p, b, o = {}) => call('POST', p, { ...o, body: b }), put: (p, b, o = {}) => call('PUT', p, { ...o, body: b }),
    patch: (p, b, o = {}) => call('PATCH', p, { ...o, body: b }), del: (p, o) => call('DELETE', p, o), upload: (p, form) => call('POST', p, { form }),
    get cookie() { return cookie; }
  };
}

let seq = 0;
/** Registers and verifies a new user through the public API (devCode is returned in test mode). */
export async function newUser(base, extra = {}) {
  const c = client(base);
  const email = `user${Date.now()}${++seq}@example.com`;
  const reg = await c.post('/api/auth/register', { name: 'Test User', email, city: 'Lahore', password: 'Secret123', ...extra });
  if (reg.status !== 201) throw new Error('register failed ' + JSON.stringify(reg.data));
  const ver = await c.post('/api/auth/verify', { email, code: reg.data.devCode });
  if (ver.status !== 200) throw new Error('verify failed ' + JSON.stringify(ver.data));
  return { c, email, user: ver.data.user };
}

/** Creates an admin directly in the database (as `npm run create-admin` does) and signs in. */
export async function newAdmin(base) {
  const email = `admin${Date.now()}${++seq}@example.com`;
  await q.insert('users', {
    name: 'Admin', email, phone: null, city: 'Islamabad', password_hash: await hashPassword('TestAdminPass9'), role: 'admin',
    pharmacy_id: null, email_verified: true, suspended: false, lang: 'en', is_sample: false
  });
  const c = client(base);
  const r = await c.post('/api/auth/login', { email, password: 'TestAdminPass9' });
  if (r.status !== 200) throw new Error('admin login failed');
  return c;
}

/** A tiny valid PNG with an extra text chunk standing in for location metadata. */
export function pngWithMetadata() {
  const { deflateSync, crc32 } = zlibFns;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])) >>> 0);
    return Buffer.concat([len, Buffer.from(type), data, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(4, 0); ihdr.writeUInt32BE(4, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((4 * 3 + 1) * 4, 0x80); for (let r = 0; r < 4; r++) raw[r * 13] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('tEXt', Buffer.from('GPSLocation\u000033.6844,73.0479')), chunk('eXIf', Buffer.from('MM\u0000*secret-camera')),
    chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))
  ]);
}
import * as zlibFns from 'node:zlib';
