// Creates (or promotes) an admin account. Credentials come from the command line or
// environment variables and are never stored in the repository.
//   npm run create-admin -- --email you@example.com --name "Your Name" [--password "..."]
// Without --password a strong random password is generated and printed once.
import { randomBytes } from 'node:crypto';
import { q, connectDb, closeDb } from '../server/db/index.js';
import { hashPassword } from '../server/lib/security.js';
import { validate, passwordRule } from '../server/lib/validate.js';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const email = arg('email') || process.env.ADMIN_EMAIL;
const name = arg('name') || process.env.ADMIN_NAME || 'DawaCheck Admin';
let password = arg('password') || process.env.ADMIN_PASSWORD;
const generated = !password;
if (generated) password = randomBytes(9).toString('base64url') + '7a';

try {
  const data = validate({ email, name, password }, {
    email: { type: 'email', required: true, label: 'Email (--email)' },
    name: { type: 'string', required: true, min: 2, max: 70 },
    password: passwordRule
  });
  const hash = await hashPassword(data.password);
  await connectDb();
  const existing = await q.one('users', { email: data.email });
  if (existing) {
    await q.update('users', { id: existing.id }, { $set: { role: 'admin', name: data.name, password_hash: hash, email_verified: true, suspended: false } });
    console.log(`Updated ${data.email}: role set to admin and password replaced.`);
  } else {
    await q.insert('users', {
      name: data.name, email: data.email, phone: null, city: 'Islamabad', password_hash: hash, role: 'admin',
      pharmacy_id: null, email_verified: true, suspended: false, lang: 'en', is_sample: false
    });
    console.log(`Created admin account ${data.email}.`);
  }
  if (generated) console.log(`Generated password (shown once, store it safely): ${password}`);
} catch (err) {
  console.error(err.fields ? Object.values(err.fields).join('\n') : err.message);
  console.error('Usage: npm run create-admin -- --email you@example.com [--name "Your Name"] [--password "Secret123"]');
  process.exitCode = 1;
} finally {
  await closeDb();
}
