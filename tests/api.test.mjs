// Integration tests: the real Express app and a temporary MongoDB database, exercised over HTTP.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, newUser, newAdmin, pngWithMetadata, q, col } from './helpers.mjs';
import { runBackup, restoreBackup } from '../server/lib/backup.js';

let srv; let base; let guest;
before(async () => { srv = await startServer(); base = srv.base; guest = client(base); });
after(async () => { await srv.close(); });

const pharmacyIn = async (city) => (await q.one('pharmacies', { city }, { sort: { id: 1 } })).id;

test('T01 FR-01 search: autocomplete tolerates spelling mistakes', async () => {
  const r = await guest.get('/api/medicines/suggest?q=paracetmol');
  assert.equal(r.status, 200);
  assert.ok(r.data.medicines.length > 0);
  assert.ok(r.data.medicines.every((m) => m.ingredient === 'Paracetamol'));
});

test('T02 FR-02 search by active ingredient, with filters, paging and "did you mean"', async () => {
  const r = await guest.get('/api/medicines?q=omeprazole&by=ingredient&limit=5');
  assert.equal(r.status, 200);
  assert.ok(r.data.total >= 2 && r.data.results.length <= 5);
  assert.ok(r.data.results.every((m) => m.ingredient === 'Omeprazole'));
  const typo = await guest.get('/api/medicines?q=omeprazol');
  assert.ok(typo.data.total > 0);
  const fuzzy = await guest.get('/api/medicines?q=omeprazle');
  assert.equal(fuzzy.data.fuzzy, true);
  assert.equal(fuzzy.data.didYouMean, 'Omeprazole');
  const none = await guest.get('/api/medicines?q=qqqqzzzz');
  assert.equal(none.data.total, 0);
  const inject = await guest.get(`/api/medicines?q=${encodeURIComponent("%' OR 1=1 --")}`);
  assert.equal(inject.status, 200);
  assert.equal(inject.data.total, 0, 'SQL wildcards and quotes are treated as text');
});

test('T03 FR-03/04 medicine page shows MRP source and date, equivalents sorted by unit price with savings', async () => {
  const r = await guest.get('/api/medicines/reliva-500');
  assert.equal(r.status, 200);
  const m = r.data.medicine;
  assert.ok(m.priceSource && m.priceUpdated && typeof m.priceAgeDays === 'number');
  const eq = r.data.equivalents;
  assert.ok(eq.length >= 1);
  assert.ok(eq.every((e) => e.ingredient === m.ingredient && e.strength === m.strength && e.form === m.form));
  for (let i = 1; i < eq.length; i++) assert.ok(eq[i - 1].perUnit <= eq[i].perUnit);
  const cheaper = eq.find((e) => e.perUnit < m.perUnit);
  assert.ok(cheaper.savingPerPack > 0 && cheaper.savingPercent > 0);
  assert.equal((await guest.get('/api/medicines/no-such-medicine')).status, 404);
});

test('T04 FR-05 narrow therapeutic index medicines are flagged', async () => {
  const nti = await q.one('medicines', { nti: true });
  const r = await guest.get('/api/medicines/' + nti.slug);
  assert.equal(r.data.medicine.nti, true);
});

test('T05 NFR-13 prices older than 60 days are flagged as possibly outdated', async () => {
  const old = await q.one('medicines', { price_updated: { $lt: new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10) } });
  assert.ok(old, 'sample data contains some outdated prices');
  assert.equal((await guest.get('/api/medicines/' + old.slug)).data.medicine.priceOutdated, true);
});

test('T06 FR-08 registration, email OTP verification, login by email or phone, logout and password reset', async () => {
  const c = client(base);
  const email = `otp${Date.now()}@example.com`;
  const bad = await c.post('/api/auth/register', { name: 'A', email: 'nope', city: 'Mars', password: 'short' });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.data.fields).sort(), ['city', 'email', 'name', 'password']);
  const reg = await c.post('/api/auth/register', { name: 'Otp User', email, phone: '+92 321 7654321', city: 'Karachi', password: 'Secret123' });
  assert.equal(reg.status, 201);
  assert.match(reg.data.devCode, /^\d{6}$/);
  assert.equal(await q.count('email_outbox', { to_email: email }), 1);
  const stored = (await q.one('users', { email })).password_hash;
  assert.ok(!stored.includes('Secret123') && stored.startsWith('$2'));
  const unverified = await c.post('/api/auth/login', { email, password: 'Secret123' });
  assert.equal(unverified.status, 403);
  assert.equal(unverified.data.needsVerification, true);
  assert.equal((await c.post('/api/auth/verify', { email, code: '000000' })).status, 400);
  const code = reg.data.devCode; // a new code is not issued within the 60-second resend window
  const ok = await c.post('/api/auth/verify', { email, code });
  assert.equal(ok.status, 200);
  assert.equal((await c.get('/api/auth/me')).data.user.email, email);
  assert.equal((await c.post('/api/auth/logout')).status, 200);
  assert.equal((await c.get('/api/auth/me')).data.user, null);
  assert.equal((await c.post('/api/auth/login', { email, password: 'Wrong1234' })).status, 401);
  const forgot = await c.post('/api/auth/forgot', { email });
  const reset = await c.post('/api/auth/reset', { email, code: forgot.data.devCode, password: 'NewSecret9' });
  assert.equal(reset.status, 200);
  assert.equal((await client(base).post('/api/auth/login', { email, password: 'NewSecret9' })).status, 200);
  const byPhone = await client(base).post('/api/auth/login', { email: '0321-7654321', password: 'NewSecret9' });
  assert.equal(byPhone.status, 200, 'FR-08: sign in with the phone number (any common format)');
  assert.equal(byPhone.data.user.email, email);
  const taken = await client(base).post('/api/auth/register', { name: 'Other', email: `other${Date.now()}@example.com`, phone: '03217654321', city: 'Lahore', password: 'Secret123' });
  assert.equal(taken.status, 409, 'a phone number belongs to one verified account');
  const unknown = await c.post('/api/auth/forgot', { email: 'ghost@example.com' });
  assert.equal(unknown.status, 200, 'does not reveal whether an account exists');
});

test('T07 NFR-09 CSRF guard: state-changing API requests need the X-Requested-With header', async () => {
  const r = await client(base).post('/api/auth/login', { email: 'a@b.co', password: 'x' }, { csrf: false });
  assert.equal(r.status, 403);
});

test('T08 FR-07 stock reports: submit, confirm (FR-14 confidence) and 72-hour expiry', async () => {
  const a = await newUser(base); const b = await newUser(base);
  assert.equal((await guest.post('/api/stock-reports', { medicine: 'reliva-500', pharmacyId: await pharmacyIn('Lahore'), status: 'in' })).status, 401);
  const r = await a.c.post('/api/stock-reports', { medicine: 'reliva-500', pharmacyId: await pharmacyIn('Lahore'), status: 'in', note: '<script>alert(1)</script>' });
  assert.equal(r.status, 201);
  assert.equal((await a.c.post(`/api/stock-reports/${r.data.id}/confirm`)).status, 400, 'cannot confirm own report');
  const conf = await b.c.post(`/api/stock-reports/${r.data.id}/confirm`);
  assert.equal(conf.status, 201);
  assert.equal(conf.data.confirmations, 1);
  const page = await b.c.get('/api/medicines/reliva-500?city=Lahore');
  const mine = page.data.stock.find((s) => s.id === r.data.id);
  assert.equal(mine.confirmations, 1);
  assert.equal(mine.confirmedByMe, true);
  await q.update('stock_reports', { id: r.data.id }, { $set: { created_at: new Date(Date.now() - 73 * 3600000).toISOString() } });
  const later = await guest.get('/api/medicines/reliva-500?city=Lahore');
  assert.ok(!later.data.stock.some((s) => s.id === r.data.id), 'reports older than 72 hours are hidden');
});

test('T09 FR-06 pharmacy map lists pharmacies with the latest report and nearest-city lookup', async () => {
  const r = await guest.get('/api/pharmacies?city=Karachi&medicine=reliva-500');
  assert.equal(r.status, 200);
  assert.ok(r.data.pharmacies.length > 0 && r.data.pharmacies.every((p) => p.city === 'Karachi' && p.lat && p.lng));
  const near = await guest.get('/api/pharmacies?lat=31.52&lng=74.35');
  assert.equal(near.data.nearestCity, 'Lahore');
  assert.ok(near.data.pharmacies[0].distanceKm <= near.data.pharmacies.at(-1).distanceKm);
});

test('T10 FR-09 overcharge report with receipt: validation, metadata stripped, admin-only receipt', async () => {
  const u = await newUser(base);
  const islamabad = await pharmacyIn('Islamabad');
  const form = (price, withReceipt = true) => {
    const f = new FormData();
    f.set('medicine', 'reliva-500'); f.set('pharmacyId', String(islamabad)); f.set('pricePaid', String(price));
    f.set('purchaseDate', new Date().toISOString().slice(0, 10));
    if (withReceipt) f.set('receipt', new Blob([pngWithMetadata()], { type: 'image/png' }), 'receipt.png');
    return f;
  };
  const low = await u.c.upload('/api/overcharge-reports', form(100, false));
  assert.equal(low.status, 400);
  assert.ok(low.data.fields.pricePaid);
  const ok = await u.c.upload('/api/overcharge-reports', form(260));
  assert.equal(ok.status, 201);
  assert.equal(ok.data.overchargeAmount, 80);
  const row = await q.one('overcharge_reports', { id: ok.data.id });
  assert.equal(row.status, 'pending');
  assert.ok(row.receipt_file);
  assert.equal((await u.c.get(`/api/admin/overcharge-reports/${ok.data.id}/receipt`)).status, 403);
  const admin = await newAdmin(base);
  const receipt = await fetch(`${base}/api/admin/overcharge-reports/${ok.data.id}/receipt`, { headers: { Cookie: admin.cookie } });
  assert.equal(receipt.status, 200);
  const bytes = Buffer.from(await receipt.arrayBuffer());
  assert.ok(!bytes.includes(Buffer.from('GPSLocation')));
  assert.equal((await fetch(`${base}/uploads/receipts/${row.receipt_file}`)).status !== 200 || false, true, 'receipts are not publicly served');
  const before = (await guest.get('/api/stats')).data.cities.find((c) => c.city === 'Islamabad').overcharge.reports;
  assert.equal((await admin.post(`/api/admin/overcharge-reports/${ok.data.id}/decision`, { decision: 'approve' })).status, 200);
  const afterStats = (await guest.get('/api/stats')).data.cities.find((c) => c.city === 'Islamabad').overcharge.reports;
  assert.equal(afterStats, before + 1, 'FR-16 statistics count approved reports only');
});

test('T11 NFR-08 rate limit: at most 10 reports per user per hour', async () => {
  const u = await newUser(base);
  const ph = await pharmacyIn('Karachi');
  const slugs = (await q.many('medicines', {}, { sort: { id: 1 }, limit: 11 })).map((m) => m.slug);
  for (let i = 0; i < 10; i++) assert.equal((await u.c.post('/api/stock-reports', { medicine: slugs[i], pharmacyId: ph, status: 'in' })).status, 201);
  const blocked = await u.c.post('/api/stock-reports', { medicine: slugs[10], pharmacyId: ph, status: 'in' });
  assert.equal(blocked.status, 429);
});

test('T12 FR-11/12 saved medicines with price alerts and restock alerts send emails', async () => {
  const u = await newUser(base);
  const other = (await q.one('medicines', { slug: { $ne: 'reliva-500' } }, { sort: { id: -1 } })).slug;
  assert.equal((await u.c.put('/api/me/saved/reliva-500')).status, 200);
  assert.equal((await u.c.post('/api/me/restock-alerts', { medicine: other, city: 'Lahore' })).status, 201);
  const dash = await u.c.get('/api/me/dashboard');
  assert.equal(dash.data.saved.length, 1);
  assert.equal(dash.data.restockAlerts.length, 1);
  // An admin price change emails everyone who saved the medicine.
  const admin = await newAdmin(base);
  const med = await q.one('medicines', { slug: 'reliva-500' });
  const upd = await admin.put(`/api/admin/medicines/${med.id}`, {
    brand: med.brand, ingredient: med.ingredient, strength: med.strength, form: med.form, pack_size: med.pack_size,
    mrp: med.mrp + 5, manufacturer: med.manufacturer, category: med.category, price_source: 'DRAP SRO test', price_date: new Date().toISOString().slice(0, 10)
  });
  assert.equal(upd.status, 200, JSON.stringify(upd.data));
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(await q.count('email_outbox', { to_email: u.email, kind: 'price-alert' }) >= 1);
  // An "in stock" report in that city triggers the restock email.
  const reporter = await newUser(base);
  await reporter.c.post('/api/stock-reports', { medicine: other, pharmacyId: await pharmacyIn('Lahore'), status: 'in' });
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(await q.count('email_outbox', { to_email: u.email, kind: 'restock-alert' }) >= 1);
  assert.equal((await u.c.del('/api/me/saved/reliva-500')).status, 200);
});

test('T13 FR-13 pharmacist verification: apply, admin approves, reports carry the badge', async () => {
  const u = await newUser(base);
  const ph = await pharmacyIn('Islamabad');
  assert.equal((await u.c.post('/api/me/pharmacist-application', { pharmacyId: ph, licenseNumber: 'PPC-77777' })).status, 201);
  const admin = await newAdmin(base);
  const list = await admin.get('/api/admin/pharmacist-applications?status=pending');
  const app = list.data.applications.find((a) => a.email === u.email);
  assert.equal((await admin.post(`/api/admin/pharmacist-applications/${app.id}/decision`, { decision: 'approve' })).status, 200);
  assert.equal((await u.c.get('/api/auth/me')).data.user.role, 'pharmacist');
  const rep = await u.c.post('/api/stock-reports', { medicine: 'reliva-500', pharmacyId: ph, status: 'in' });
  assert.equal(rep.data.byPharmacist, true);
});

test('T14 NFR-11 role-based access: admin API refuses guests and ordinary users', async () => {
  const u = await newUser(base);
  assert.equal((await guest.get('/api/admin/overview')).status, 401);
  assert.equal((await u.c.get('/api/admin/overview')).status, 403);
  assert.equal((await u.c.get('/api/me/dashboard')).status, 200);
  assert.equal((await guest.get('/api/me/dashboard')).status, 401);
});

test('T15 FR-10 admin CSV price import: preview validates, apply updates prices and history', async () => {
  const admin = await newAdmin(base);
  const csv = 'brand,ingredient,strength,form,pack_size,mrp,manufacturer,price_source,price_date\n'
    + 'Reliva 500,Paracetamol,500 mg,Tablet,20,199,Cedar Health,DRAP SRO 9(I)/2026,2026-12-01\n'
    + 'Newbrand 10,Cetirizine,10 mg,Tablet,10,55,New Labs,DRAP SRO 9(I)/2026,2026-12-01\n'
    + 'Broken,,10 mg,Pill,0,-3,,,\n';
  const send = (mode) => { const f = new FormData(); f.set('file', new Blob([csv], { type: 'text/csv' }), 'p.csv'); return admin.upload(`/api/admin/prices/import?mode=${mode}`, f); };
  const preview = await send('preview');
  assert.equal(preview.status, 200);
  assert.equal(preview.data.summary.errors, 1);
  assert.equal(preview.data.summary.priceChange, 1);
  assert.equal(preview.data.summary.create, 1);
  assert.equal(await q.one('medicines', { brand: 'Newbrand 10' }), null, 'preview saves nothing');
  const refused = await send('apply');
  assert.equal(refused.status, 400, 'a file with errors is not applied');
  const good = csv.split('\n').slice(0, 3).join('\n') + '\n';
  const f = new FormData(); f.set('file', new Blob([good], { type: 'text/csv' }), 'p.csv');
  const applied = await admin.upload('/api/admin/prices/import?mode=apply', f);
  assert.equal(applied.status, 200, JSON.stringify(applied.data));
  assert.equal((await q.one('medicines', { slug: 'reliva-500' })).mrp, 199);
  assert.ok(await q.one('medicines', { brand: 'Newbrand 10' }));
  assert.ok(await q.count('price_history', { medicine_id: (await q.one('medicines', { slug: 'reliva-500' })).id, new_mrp: 199 }) >= 1);
  const exported = await fetch(`${base}/api/admin/prices/export.csv`, { headers: { Cookie: admin.cookie } });
  assert.match(exported.headers.get('content-type'), /text\/csv/);
});

test('T16 FR-10 admin moderation: remove a false stock report', async () => {
  const u = await newUser(base);
  const r = await u.c.post('/api/stock-reports', { medicine: 'reliva-500', pharmacyId: await pharmacyIn('Islamabad'), status: 'out' });
  const admin = await newAdmin(base);
  assert.equal((await admin.post(`/api/admin/stock-reports/${r.data.id}/moderate`, { action: 'remove' })).status, 200);
  const page = await guest.get('/api/medicines/reliva-500?city=Islamabad');
  assert.ok(!page.data.stock.some((s) => s.id === r.data.id));
});

test('T17 FR-17 guides are bilingual and admin-managed', async () => {
  const list = await guest.get('/api/guides');
  assert.ok(list.data.guides.length >= 4);
  const g = list.data.guides[0];
  assert.ok(g.title.en && g.title.ur);
  const admin = await newAdmin(base);
  const created = await admin.post('/api/admin/guides', {
    slug: 'test-guide', title_en: 'Test guide', title_ur: 'آزمائشی رہنمائی', excerpt_en: 'Short summary here', excerpt_ur: 'مختصر خلاصہ یہاں',
    body_en: 'This is the first paragraph of the guide.\n\nThis is the second paragraph of the guide.', body_ur: 'یہ رہنمائی کا پہلا پیراگراف ہے جو کافی لمبا ہے۔', category: 'USING DAWACHECK', read_minutes: 3, tone: 'mint', icon: 'info', published: true
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const page = await guest.get('/api/guides/test-guide');
  assert.equal(page.status, 200);
  assert.equal(page.data.guide.body.en.length, 2);
});

test('T18 FR-16 statistics page data and security headers', async () => {
  const r = await guest.get('/api/stats');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.cities.map((c) => c.city), ['Islamabad', 'Lahore', 'Karachi']);
  assert.equal(r.data.monthly.length, 6);
  const home = await fetch(base + '/');
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await guest.get('/api/nothing-here')).status, 404);
});

test('T19 NFR-12 MongoDB: health check, schema validation, backup and restore', async () => {
  const health = await guest.get('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.database, 'up');
  // The database itself rejects documents that break the collection's $jsonSchema rules.
  await assert.rejects(col('medicines').insertOne({ id: 999999, brand: 'No price' }), (err) => err.code === 121);
  await assert.rejects(col('stock_reports').insertOne({ id: 999999, medicine_id: 1, pharmacy_id: 1, user_id: 1, status: 'maybe', moderation: 'visible', created_at: new Date().toISOString() }), (err) => err.code === 121);
  // Sessions expire through a TTL index.
  const ttl = (await col('sessions').indexes()).find((i) => i.key.expires_at === 1);
  assert.equal(ttl.expireAfterSeconds, 0);
  // Backup -> change data -> restore brings the old data back.
  const before = await q.count('medicines');
  const folder = await runBackup();
  await q.update('medicines', { slug: 'reliva-500' }, { $set: { mrp: 1 } });
  await q.insert('feedback', { rating: 5, comment: 'after backup', query: '', user_id: null });
  const restored = await restoreBackup(folder);
  assert.ok(restored.documents > before);
  assert.notEqual((await q.one('medicines', { slug: 'reliva-500' })).mrp, 1);
  assert.equal(await q.count('feedback', { comment: 'after backup' }), 0);
  assert.equal(await q.count('medicines'), before);
});

test('T20 admin deletes cascade: removing a medicine or pharmacy removes its dependent records', async () => {
  const admin = await newAdmin(base);
  const today = new Date().toISOString().slice(0, 10);
  assert.equal((await admin.post('/api/admin/medicines', {
    brand: 'Cascadol 250', ingredient: 'Paracetamol', strength: '250 mg', form: 'tablet', pack_size: 10, mrp: 50,
    manufacturer: 'Test Labs', category: 'Pain & fever', price_source: 'DRAP SRO test', price_date: today
  })).status, 201);
  const med = await q.one('medicines', { brand: 'Cascadol 250' });
  assert.equal(med.form, 'Tablet');
  assert.equal((await admin.post('/api/admin/medicines', {
    brand: 'cascadol 250', ingredient: 'Paracetamol', strength: '250 MG', form: 'Tablet', pack_size: 10, mrp: 50,
    manufacturer: 'Test Labs', price_source: 'DRAP SRO test', price_date: today
  })).status, 409, 'same brand, strength and form (any letter case) is a duplicate');
  const u = await newUser(base);
  const ph = await pharmacyIn('Karachi');
  await u.c.put(`/api/me/saved/${med.slug}`);
  await u.c.post('/api/me/restock-alerts', { medicine: med.slug, city: 'Karachi' });
  const rep = await u.c.post('/api/stock-reports', { medicine: med.slug, pharmacyId: ph, status: 'in' });
  const other = await newUser(base);
  await other.c.post(`/api/stock-reports/${rep.data.id}/confirm`);
  assert.equal((await admin.del(`/api/admin/medicines/${med.id}`)).status, 200);
  assert.equal(await q.count('saved_medicines', { medicine_id: med.id }), 0);
  assert.equal(await q.count('restock_alerts', { medicine_id: med.id }), 0);
  assert.equal(await q.count('price_history', { medicine_id: med.id }), 0);
  assert.equal(await q.count('stock_reports', { medicine_id: med.id }), 0);
  assert.equal(await q.count('report_confirmations', { report_id: rep.data.id }), 0);
  assert.equal((await guest.get(`/api/medicines/${med.slug}`)).status, 404);

  assert.equal((await admin.post('/api/admin/pharmacies', { name: 'Cascade Pharmacy', city: 'Lahore', area: 'Test Area', lat: 31.5, lng: 74.3 })).status, 201);
  const pharmacy = await q.one('pharmacies', { name: 'Cascade Pharmacy' });
  assert.equal(pharmacy.verified, true);
  await u.c.post('/api/stock-reports', { medicine: 'reliva-500', pharmacyId: pharmacy.id, status: 'out' });
  assert.equal((await admin.del(`/api/admin/pharmacies/${pharmacy.id}`)).status, 200);
  assert.equal(await q.count('stock_reports', { pharmacy_id: pharmacy.id }), 0);
  assert.equal((await admin.del(`/api/admin/pharmacies/${pharmacy.id}`)).status, 404);
});

test('T21 NFR-09 MongoDB operator injection is neutralised by validation', async () => {
  const u = await newUser(base);
  // A classic NoSQL login bypass: objects instead of strings. Validation turns them into plain text.
  const bypass = await guest.post('/api/auth/login', { email: { $ne: null }, password: { $ne: null } });
  assert.equal(bypass.status, 400);
  assert.equal(bypass.data.user, undefined);
  const byField = await guest.post('/api/auth/login', { email: u.email, password: { $gt: '' } });
  assert.equal(byField.status, 401, 'an object password is just a wrong password');
  // Operators in the query string are treated as text, not as query operators.
  const search = await guest.get('/api/medicines?q[$ne]=x&category[$exists]=true');
  assert.equal(search.status, 200);
  assert.equal(search.data.total, 0);
  const regex = await guest.get('/api/medicines?q=' + encodeURIComponent('.*'));
  assert.equal(regex.data.fuzzy, false);
  assert.equal(regex.data.total, 0, 'regular-expression characters are escaped');
  assert.equal((await guest.get('/api/medicines/' + encodeURIComponent('{"$ne":null}'))).status, 404);
  const report = await u.c.post('/api/stock-reports', { medicine: { $ne: null }, pharmacyId: { $gt: 0 }, status: 'in' });
  assert.equal(report.status, 400);
});
