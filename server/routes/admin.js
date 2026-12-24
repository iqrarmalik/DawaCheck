// Admin-only API (FR-10, FR-13, FR-17, NFR-11). Every route below requires role = admin,
// checked on the server for each request; hiding buttons in the UI is not relied upon.
import { Router } from 'express';
import multer from 'multer';
import { existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { q, col, nowIso, byIds, containsCi } from '../db/index.js';
import { config } from '../config.js';
import { ah } from '../lib/http.js';
import { validate, HttpError, idParam, CITIES, FORMS } from '../lib/validate.js';
import { requireRole } from '../lib/auth.js';
import { csvToObjects, toCsv } from '../lib/csv.js';
import { presentMedicine, unitForForm, slugify, uniqueSlug, findEquivalents, matchKey, nameKey } from '../lib/medicines.js';
import { notifyPriceChange } from '../lib/notify.js';
import { sendEmail } from '../lib/mailer.js';
import { cutoffIso } from '../lib/stock.js';
import { invalidateMedicineCache } from './medicines.js';

const router = Router();
router.use(requireRole('admin')); // mounted at /api/admin only

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.csv$/i.test(file.originalname))
});

const pageParams = (query) => validate(query, {
  q: { type: 'string', max: 80 },
  status: { type: 'string', max: 20 },
  page: { type: 'int', min: 1, max: 10000, default: 1 }
});
const PAGE = 25;


// ---------- Overview ----------
router.get('/overview', ah(async (_req, res) => {
  const month = cutoffIso(24 * 30);
  const staleDate = new Date(Date.now() - config.priceStaleDays * 86400000).toISOString().slice(0, 10);
  const [searchAgg, durations, eqGroups, totalMeds, rating] = await Promise.all([
    q.aggregate('search_logs', [
      { $match: { created_at: { $gte: month } } },
      { $group: { _id: null, total: { $sum: 1 }, found: { $sum: { $cond: [{ $gt: ['$results', 0] }, 1, 0] } }, avgMs: { $avg: '$duration_ms' } } }
    ]),
    q.many('search_logs', { created_at: { $gte: month } }, { projection: { duration_ms: 1 }, sort: { duration_ms: 1 } }),
    // Medicines that have at least one equivalent = members of match groups larger than one.
    q.aggregate('medicines', [{ $group: { _id: '$match_key', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $group: { _id: null, n: { $sum: '$n' } } }]),
    q.count('medicines'),
    q.aggregate('feedback', [{ $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }])
  ]);
  const searches = searchAgg[0] || { total: 0, found: 0, avgMs: 0 };
  const d = durations.map((r) => r.duration_ms);
  const p95 = d.length ? d[Math.min(d.length - 1, Math.floor(d.length * 0.95))] : 0;
  const withEq = eqGroups[0]?.n || 0;
  const imports = await q.many('csv_imports', {}, { sort: { id: -1 }, limit: 5 });
  const admins = await byIds('users', imports.map((i) => i.admin_id), { id: 1, name: 1 });
  const [currentPrices, outdatedPrices, pharmacies, users, pharmacists, pendingApplications, pendingOvercharge, activeStockReports, totalStockReports] = await Promise.all([
    q.count('medicines', { price_updated: { $gte: staleDate } }),
    q.count('medicines', { price_updated: { $lt: staleDate } }),
    q.count('pharmacies'),
    q.count('users', { email_verified: true }),
    q.count('users', { role: 'pharmacist' }),
    q.count('pharmacist_applications', { status: 'pending' }),
    q.count('overcharge_reports', { status: 'pending' }),
    q.count('stock_reports', { moderation: 'visible', created_at: { $gte: cutoffIso(config.stockHideHours) } }),
    q.count('stock_reports')
  ]);
  res.json({
    counts: {
      medicines: totalMeds, currentPrices, outdatedPrices, pharmacies, users, pharmacists,
      pendingApplications, pendingOvercharge, activeStockReports, totalStockReports
    },
    success: {
      searches: searches.total,
      searchHitRate: searches.total ? Math.round((searches.found / searches.total) * 100) : null,
      avgSearchMs: Math.round((searches.avgMs || 0) * 10) / 10,
      p95SearchMs: Math.round(p95 * 10) / 10,
      medicinesWithEquivalentPercent: totalMeds ? Math.round((withEq / totalMeds) * 100) : 0,
      avgRating: rating[0] ? Math.round(rating[0].avg * 100) / 100 : null,
      ratings: rating[0]?.n || 0
    },
    recentImports: imports.map((i) => ({ ...i, admin: admins.get(i.admin_id)?.name || null }))
  });
}));

// ---------- Medicines + CSV price upload ----------
const MED_FIELDS = {
  brand: { type: 'string', required: true, min: 2, max: 80, label: 'Brand' },
  ingredient: { type: 'string', required: true, min: 2, max: 120, label: 'Active ingredient' },
  strength: { type: 'string', required: true, min: 1, max: 40, label: 'Strength' },
  form: { type: 'string', required: true, oneOf: FORMS, label: 'Dosage form' },
  pack_size: { type: 'number', required: true, min: 0.1, max: 10000, label: 'Pack size' },
  mrp: { type: 'number', required: true, min: 0.01, max: 1000000, label: 'MRP' },
  manufacturer: { type: 'string', required: true, min: 2, max: 100, label: 'Manufacturer' },
  category: { type: 'string', max: 60, default: 'General', label: 'Category' },
  nti: { type: 'bool', default: false },
  price_source: { type: 'string', required: true, min: 3, max: 160, label: 'Price source' },
  price_date: { type: 'date', required: true, notFuture: true, label: 'Price date' }
};
const TONES = ['mint', 'peach', 'blue', 'violet'];
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

router.get('/medicines', ah(async (req, res) => {
  const p = pageParams(req.query);
  const filter = p.q ? { $or: [{ brand: containsCi(p.q) }, { ingredient: containsCi(p.q) }] } : {};
  const [total, rows] = await Promise.all([
    q.count('medicines', filter),
    col('medicines').aggregate([
      { $match: filter },
      { $addFields: { brand_lc: { $toLower: '$brand' } } },
      { $sort: { brand_lc: 1, id: 1 } },
      { $skip: (p.page - 1) * PAGE },
      { $limit: PAGE },
      { $project: { _id: 0, brand_lc: 0 } }
    ]).toArray()
  ]);
  res.json({ medicines: rows.map(presentMedicine), total, page: p.page, pages: Math.max(1, Math.ceil(total / PAGE)) });
}));

function normaliseMedicineInput(body) {
  const input = { ...body };
  if (typeof input.form === 'string') input.form = capitalize(input.form.trim());
  return validate(input, MED_FIELDS);
}

/** Applies one validated row. Returns { action, ...summary }. With apply=false nothing is written. */
async function upsertMedicine(row, adminId, { apply }) {
  const existing = await q.one('medicines', { name_key: nameKey(row) });
  if (!existing) {
    if (!apply) return { action: 'create', brand: row.brand, strength: row.strength, form: row.form, newMrp: row.mrp };
    const slug = await uniqueSlug(slugify(row.brand, row.strength, row.form));
    const now = nowIso();
    const med = await q.insert('medicines', {
      slug, brand: row.brand, ingredient: row.ingredient, strength: row.strength, form: row.form, pack_size: row.pack_size,
      unit: unitForForm(row.form), mrp: row.mrp, manufacturer: row.manufacturer, category: row.category || 'General',
      nti: Boolean(row.nti), price_source: row.price_source, price_updated: row.price_date,
      tone: TONES[Math.floor(Math.random() * TONES.length)], is_sample: false,
      match_key: matchKey(row), name_key: nameKey(row), updated_at: now
    });
    await q.insert('price_history', { medicine_id: med.id, old_mrp: null, new_mrp: row.mrp, source: row.price_source, changed_by: adminId, changed_at: now });
    return { action: 'create', brand: row.brand, strength: row.strength, form: row.form, newMrp: row.mrp, id: med.id };
  }
  const priceChanged = Math.abs(existing.mrp - row.mrp) > 0.001;
  const otherChanged = existing.ingredient !== row.ingredient || existing.pack_size !== row.pack_size || existing.manufacturer !== row.manufacturer
    || existing.category !== (row.category || existing.category) || Boolean(existing.nti) !== Boolean(row.nti)
    || existing.price_source !== row.price_source || existing.price_updated !== row.price_date
    || existing.brand !== row.brand || existing.strength !== row.strength || existing.form !== row.form;
  const summary = { brand: existing.brand, strength: existing.strength, form: existing.form, oldMrp: existing.mrp, newMrp: row.mrp };
  if (!priceChanged && !otherChanged) return { action: 'unchanged', ...summary };
  if (!apply) return { action: priceChanged ? 'price-change' : 'update', ...summary };
  const now = nowIso();
  await q.update('medicines', { id: existing.id }, {
    $set: {
      brand: row.brand, strength: row.strength, form: row.form, ingredient: row.ingredient, pack_size: row.pack_size,
      unit: unitForForm(row.form), mrp: row.mrp, manufacturer: row.manufacturer, category: row.category || existing.category,
      nti: Boolean(row.nti), price_source: row.price_source, price_updated: row.price_date, is_sample: false,
      match_key: matchKey(row), name_key: nameKey(row), updated_at: now
    }
  });
  if (priceChanged) {
    await q.insert('price_history', { medicine_id: existing.id, old_mrp: existing.mrp, new_mrp: row.mrp, source: row.price_source, changed_by: adminId, changed_at: now });
  }
  return { action: priceChanged ? 'price-change' : 'update', ...summary, id: existing.id };
}

router.post('/medicines', ah(async (req, res) => {
  const row = normaliseMedicineInput(req.body);
  if (await q.exists('medicines', { name_key: nameKey(row) })) {
    throw new HttpError(409, 'A medicine with this brand, strength and form already exists.');
  }
  await upsertMedicine(row, req.user.id, { apply: true });
  invalidateMedicineCache();
  res.status(201).json({ message: `${row.brand} added.` });
}));

router.put('/medicines/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const existing = await q.one('medicines', { id });
  if (!existing) throw new HttpError(404, 'Medicine not found.');
  const row = normaliseMedicineInput(req.body);
  if (await q.exists('medicines', { name_key: nameKey(row), id: { $ne: id } })) {
    throw new HttpError(409, 'Another medicine already uses this brand, strength and form.');
  }
  // Point the edit at this medicine first (brand/strength/form may have changed), then apply it.
  await q.update('medicines', { id }, { $set: { brand: row.brand, strength: row.strength, form: row.form, name_key: nameKey(row) } });
  await upsertMedicine(row, req.user.id, { apply: true });
  const updated = await q.one('medicines', { id });
  if (Math.abs(existing.mrp - row.mrp) > 0.001) notifyPriceChange(updated, existing.mrp, row.mrp);
  invalidateMedicineCache();
  res.json({ message: 'Medicine updated.', medicine: presentMedicine(updated) });
}));

/** Removes stock reports and everything that depends on them. */
async function deleteStockReports(filter) {
  const ids = (await q.many('stock_reports', filter, { projection: { id: 1 } })).map((r) => r.id);
  if (ids.length) await q.removeMany('report_confirmations', { report_id: { $in: ids } });
  await q.removeMany('stock_reports', filter);
}

router.delete('/medicines/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const result = await q.remove('medicines', { id });
  if (!result.deletedCount) throw new HttpError(404, 'Medicine not found.');
  // MongoDB has no foreign keys: remove the medicine's dependent records here.
  await Promise.all([
    q.removeMany('price_history', { medicine_id: id }),
    q.removeMany('saved_medicines', { medicine_id: id }),
    q.removeMany('restock_alerts', { medicine_id: id }),
    q.removeMany('overcharge_reports', { medicine_id: id }),
    deleteStockReports({ medicine_id: id })
  ]);
  invalidateMedicineCache();
  res.json({ message: 'Medicine deleted.' });
}));

const CSV_HEADERS = ['brand', 'ingredient', 'strength', 'form', 'pack_size', 'mrp', 'manufacturer', 'category', 'nti', 'price_source', 'price_date'];

router.get('/prices/template.csv', (_req, res) => {
  res.type('text/csv').attachment('dawacheck-price-template.csv').send(toCsv(CSV_HEADERS, [
    { brand: 'Example Brand 500', ingredient: 'Paracetamol', strength: '500 mg', form: 'Tablet', pack_size: 20, mrp: 120, manufacturer: 'Example Pharma', category: 'Pain & fever', nti: 'no', price_source: 'DRAP SRO notification (number)', price_date: new Date().toISOString().slice(0, 10) }
  ]));
});

router.get('/prices/export.csv', ah(async (_req, res) => {
  const meds = await col('medicines').aggregate([
    { $addFields: { brand_lc: { $toLower: '$brand' } } }, { $sort: { brand_lc: 1, id: 1 } }, { $project: { _id: 0 } }
  ]).toArray();
  const rows = meds.map((m) => ({
    brand: m.brand, ingredient: m.ingredient, strength: m.strength, form: m.form, pack_size: m.pack_size, mrp: m.mrp,
    manufacturer: m.manufacturer, category: m.category, nti: m.nti ? 'yes' : 'no', price_source: m.price_source, price_date: m.price_updated
  }));
  res.type('text/csv').attachment(`dawacheck-prices-${new Date().toISOString().slice(0, 10)}.csv`).send(toCsv(CSV_HEADERS, rows));
}));

// POST /api/admin/prices/import?mode=preview|apply   (multipart field "file")
router.post('/prices/import', csvUpload.single('file'), ah(async (req, res) => {
  const mode = req.query.mode === 'apply' ? 'apply' : 'preview';
  if (!req.file) throw new HttpError(400, 'Choose a .csv file to upload.', { file: 'A CSV file is required.' });
  let parsed;
  try { parsed = csvToObjects(req.file.buffer.toString('utf8')); } catch (err) { throw new HttpError(400, `Could not read the CSV: ${err.message}`); }
  const required = CSV_HEADERS.filter((h) => !['category', 'nti'].includes(h));
  const missing = required.filter((h) => !parsed.headers.includes(h));
  if (missing.length) throw new HttpError(400, `The CSV is missing these columns: ${missing.join(', ')}.`);
  if (!parsed.records.length) throw new HttpError(400, 'The CSV has no data rows.');
  if (parsed.records.length > 5000) throw new HttpError(400, 'Upload at most 5,000 rows at a time.');

  const errors = [];
  const valid = [];
  const seen = new Set();
  for (const rec of parsed.records) {
    try {
      const row = normaliseMedicineInput({ ...rec, nti: /^(yes|true|1|y)$/i.test(rec.nti || '') });
      const key = nameKey(row);
      if (seen.has(key)) throw new HttpError(400, 'Duplicate row in this file.', { brand: 'Same brand, strength and form appears earlier in the file.' });
      seen.add(key);
      valid.push({ line: rec._line, row });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      errors.push({ line: rec._line, brand: rec.brand || '', messages: Object.values(err.fields || { row: err.message }) });
    }
  }
  // Nothing is written unless every row is valid, so an import never stops half-way on bad data.
  if (mode === 'apply' && errors.length) throw new HttpError(400, 'Fix the errors shown in the preview before applying the import.');

  const changes = [];
  const priceChanges = [];
  for (const { line, row } of valid) {
    const result = await upsertMedicine(row, req.user.id, { apply: mode === 'apply' });
    changes.push({ line, ...result });
    if (mode === 'apply' && result.action === 'price-change') priceChanges.push(result);
  }
  if (mode === 'apply') {
    invalidateMedicineCache();
    const updated = await byIds('medicines', priceChanges.map((c) => c.id));
    for (const c of priceChanges) if (updated.has(c.id)) notifyPriceChange(updated.get(c.id), c.oldMrp, c.newMrp);
  }

  const count = (a) => changes.filter((c) => c.action === a).length;
  const summary = {
    rows: parsed.records.length, create: count('create'), priceChange: count('price-change'), update: count('update'),
    unchanged: count('unchanged'), errors: errors.length
  };
  if (mode === 'apply') {
    await q.insert('csv_imports', {
      admin_id: req.user.id, filename: basename(req.file.originalname).slice(0, 120), rows_total: summary.rows,
      created: summary.create, updated: summary.priceChange + summary.update, unchanged: summary.unchanged, errors: summary.errors
    });
  }
  res.json({ mode, summary, changes: changes.filter((c) => c.action !== 'unchanged').map(({ id, ...c }) => c).slice(0, 300), errors: errors.slice(0, 300) });
}));

// ---------- Pharmacist applications ----------
router.get('/pharmacist-applications', ah(async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const apps = await q.many('pharmacist_applications', { status }, { sort: { created_at: -1 }, limit: 200 });
  const [users, pharmacies] = await Promise.all([byIds('users', apps.map((a) => a.user_id)), byIds('pharmacies', apps.map((a) => a.pharmacy_id))]);
  res.json({
    applications: apps.filter((a) => users.has(a.user_id) && pharmacies.has(a.pharmacy_id)).map((a) => {
      const u = users.get(a.user_id);
      const p = pharmacies.get(a.pharmacy_id);
      return {
        id: a.id, status: a.status, licenseNumber: a.license_number, adminNote: a.admin_note || '', createdAt: a.created_at, reviewedAt: a.reviewed_at || null,
        userId: u.id, name: u.name, email: u.email, phone: u.phone || null, pharmacyId: p.id, pharmacy: p.name, area: p.area, city: p.city
      };
    })
  });
}));

router.post('/pharmacist-applications/:id/decision', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const data = validate(req.body, {
    decision: { type: 'string', required: true, oneOf: ['approve', 'reject'] },
    note: { type: 'string', max: 300 }
  });
  const app = await q.one('pharmacist_applications', { id });
  if (!app) throw new HttpError(404, 'Application not found.');
  if (app.status !== 'pending') throw new HttpError(409, 'This application has already been reviewed.');
  const [user, pharmacy] = await Promise.all([q.one('users', { id: app.user_id }), q.one('pharmacies', { id: app.pharmacy_id })]);
  if (!user || !pharmacy) throw new HttpError(404, 'Application not found.');
  const status = data.decision === 'approve' ? 'approved' : 'rejected';
  // Only a still-pending application is updated, so two admins cannot decide the same one twice.
  const result = await q.update('pharmacist_applications', { id, status: 'pending' },
    { $set: { status, admin_note: data.note || '', reviewed_by: req.user.id, reviewed_at: nowIso() } });
  if (!result.modifiedCount) throw new HttpError(409, 'This application has already been reviewed.');
  if (status === 'approved') {
    await q.update('users', { id: app.user_id, role: { $ne: 'admin' } }, { $set: { role: 'pharmacist', pharmacy_id: app.pharmacy_id } });
  }
  await sendEmail({
    to: user.email, kind: 'account',
    subject: status === 'approved' ? 'Your DawaCheck pharmacist account is verified' : 'Update on your DawaCheck pharmacist application',
    text: status === 'approved'
      ? `Hello ${user.name},\n\nYour license ${app.license_number} has been verified. Stock reports you submit for ${pharmacy.name} now show a "Verified pharmacist" badge.\n\n${config.appUrl}`
      : `Hello ${user.name},\n\nWe could not verify your pharmacist application for ${pharmacy.name}.${data.note ? `\nReason: ${data.note}` : ''}\nYou can apply again with corrected details from your dashboard.\n\n${config.appUrl}`
  });
  res.json({ message: `Application ${status}.` });
}));

// ---------- Report moderation ----------
router.get('/stock-reports', ah(async (req, res) => {
  const p = pageParams(req.query);
  const moderation = p.status === 'removed' ? 'removed' : 'visible';
  const [total, rows] = await Promise.all([
    q.count('stock_reports', { moderation }),
    q.many('stock_reports', { moderation }, { sort: { created_at: -1, id: -1 }, skip: (p.page - 1) * PAGE, limit: PAGE })
  ]);
  const [meds, pharmacies, users, confirmations] = await Promise.all([
    byIds('medicines', rows.map((r) => r.medicine_id)),
    byIds('pharmacies', rows.map((r) => r.pharmacy_id)),
    byIds('users', rows.map((r) => r.user_id)),
    rows.length ? q.aggregate('report_confirmations', [{ $match: { report_id: { $in: rows.map((r) => r.id) } } }, { $group: { _id: '$report_id', n: { $sum: 1 } } }]) : []
  ]);
  const confirmBy = new Map(confirmations.map((c) => [c._id, c.n]));
  const reports = rows.filter((r) => meds.has(r.medicine_id) && pharmacies.has(r.pharmacy_id) && users.has(r.user_id)).map((r) => ({
    id: r.id, status: r.status, note: r.note || '', createdAt: r.created_at, byPharmacist: Boolean(r.by_pharmacist), moderation: r.moderation, isSample: Boolean(r.is_sample),
    brand: meds.get(r.medicine_id).brand, slug: meds.get(r.medicine_id).slug, pharmacy: pharmacies.get(r.pharmacy_id).name, city: pharmacies.get(r.pharmacy_id).city,
    reporter: users.get(r.user_id).name, reporterEmail: users.get(r.user_id).email, confirmations: confirmBy.get(r.id) || 0
  }));
  res.json({ reports, total, page: p.page, pages: Math.max(1, Math.ceil(total / PAGE)) });
}));

router.post('/stock-reports/:id/moderate', ah(async (req, res) => {
  const data = validate(req.body, { action: { type: 'string', required: true, oneOf: ['remove', 'restore'] } });
  const result = await q.update('stock_reports', { id: idParam(req.params.id) }, { $set: { moderation: data.action === 'remove' ? 'removed' : 'visible' } });
  if (!result.matchedCount) throw new HttpError(404, 'Report not found.');
  res.json({ message: data.action === 'remove' ? 'Report removed from the map.' : 'Report restored.' });
}));

router.get('/overcharge-reports', ah(async (req, res) => {
  const p = pageParams(req.query);
  const status = ['pending', 'approved', 'rejected'].includes(p.status) ? p.status : 'pending';
  const [total, rows] = await Promise.all([
    q.count('overcharge_reports', { status }),
    q.many('overcharge_reports', { status }, { sort: { created_at: -1, id: -1 }, skip: (p.page - 1) * PAGE, limit: PAGE })
  ]);
  const [meds, pharmacies, users] = await Promise.all([
    byIds('medicines', rows.map((r) => r.medicine_id)),
    byIds('pharmacies', rows.map((r) => r.pharmacy_id)),
    byIds('users', rows.map((r) => r.user_id))
  ]);
  const reports = rows.filter((r) => meds.has(r.medicine_id) && pharmacies.has(r.pharmacy_id) && users.has(r.user_id)).map((r) => {
    const m = meds.get(r.medicine_id);
    const ph = pharmacies.get(r.pharmacy_id);
    const u = users.get(r.user_id);
    return {
      id: r.id, pricePaid: r.price_paid, mrp: r.mrp_at_time, purchaseDate: r.purchase_date, notes: r.notes || '', status: r.status, createdAt: r.created_at,
      hasReceipt: Boolean(r.receipt_file), isSample: Boolean(r.is_sample),
      brand: m.brand, slug: m.slug, strength: m.strength, pharmacy: ph.name, area: ph.area, city: ph.city, reporter: u.name, reporterEmail: u.email
    };
  });
  res.json({ reports, total, page: p.page, pages: Math.max(1, Math.ceil(total / PAGE)) });
}));

router.post('/overcharge-reports/:id/decision', ah(async (req, res) => {
  const data = validate(req.body, { decision: { type: 'string', required: true, oneOf: ['approve', 'reject'] } });
  const status = data.decision === 'approve' ? 'approved' : 'rejected';
  const result = await q.update('overcharge_reports', { id: idParam(req.params.id) }, { $set: { status, reviewed_by: req.user.id, reviewed_at: nowIso() } });
  if (!result.matchedCount) throw new HttpError(404, 'Report not found.');
  res.json({ message: `Report ${status}.` });
}));

// Receipt photos are stored outside /public and are only ever served through this admin route (NFR-10).
router.get('/overcharge-reports/:id/receipt', ah(async (req, res) => {
  const row = await q.one('overcharge_reports', { id: idParam(req.params.id) }, { projection: { receipt_file: 1 } });
  if (!row?.receipt_file) throw new HttpError(404, 'No receipt for this report.');
  const file = resolve(config.uploadDir, 'receipts', basename(row.receipt_file));
  if (!existsSync(file)) throw new HttpError(404, 'Receipt file is missing.');
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(file);
}));

// ---------- Pharmacies ----------
const PHARMACY_FIELDS = {
  name: { type: 'string', required: true, min: 3, max: 100, label: 'Name' },
  city: { type: 'string', required: true, oneOf: CITIES, label: 'City' },
  area: { type: 'string', required: true, min: 2, max: 80, label: 'Area' },
  address: { type: 'string', max: 200, label: 'Address' },
  lat: { type: 'number', required: true, min: 23, max: 38, label: 'Latitude' },
  lng: { type: 'number', required: true, min: 60, max: 78, label: 'Longitude' },
  verified: { type: 'bool', default: true }
};

router.get('/pharmacies', ah(async (req, res) => {
  const p = pageParams(req.query);
  const filter = p.q ? { $or: [{ name: containsCi(p.q) }, { area: containsCi(p.q) }, { city: containsCi(p.q) }] } : {};
  const list = await q.many('pharmacies', filter, { sort: { city: 1, name: 1 } });
  const ids = list.map((ph) => ph.id);
  const [reports, pharmacists] = await Promise.all([
    q.aggregate('stock_reports', [{ $match: { pharmacy_id: { $in: ids } } }, { $group: { _id: '$pharmacy_id', n: { $sum: 1 } } }]),
    q.aggregate('users', [{ $match: { pharmacy_id: { $in: ids }, role: 'pharmacist' } }, { $group: { _id: '$pharmacy_id', n: { $sum: 1 } } }])
  ]);
  const r = new Map(reports.map((x) => [x._id, x.n]));
  const ph = new Map(pharmacists.map((x) => [x._id, x.n]));
  res.json({ pharmacies: list.map((x) => ({ ...x, reports: r.get(x.id) || 0, pharmacists: ph.get(x.id) || 0 })) });
}));

router.post('/pharmacies', ah(async (req, res) => {
  const d = validate(req.body, PHARMACY_FIELDS);
  await q.insert('pharmacies', { name: d.name, city: d.city, area: d.area, address: d.address || '', lat: d.lat, lng: d.lng, verified: Boolean(d.verified), is_sample: false });
  res.status(201).json({ message: `${d.name} added to the map.` });
}));

router.put('/pharmacies/:id', ah(async (req, res) => {
  const d = validate(req.body, PHARMACY_FIELDS);
  const result = await q.update('pharmacies', { id: idParam(req.params.id) }, {
    $set: { name: d.name, city: d.city, area: d.area, address: d.address || '', lat: d.lat, lng: d.lng, verified: Boolean(d.verified), is_sample: false }
  });
  if (!result.matchedCount) throw new HttpError(404, 'Pharmacy not found.');
  res.json({ message: 'Pharmacy updated.' });
}));

router.delete('/pharmacies/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const result = await q.remove('pharmacies', { id });
  if (!result.deletedCount) throw new HttpError(404, 'Pharmacy not found.');
  // Remove dependent records; pharmacists of this pharmacy go back to a normal account.
  await Promise.all([
    q.removeMany('pharmacist_applications', { pharmacy_id: id }),
    q.removeMany('overcharge_reports', { pharmacy_id: id }),
    deleteStockReports({ pharmacy_id: id }),
    q.updateMany('users', { pharmacy_id: id, role: 'pharmacist' }, { $set: { role: 'user', pharmacy_id: null } }),
    q.updateMany('users', { pharmacy_id: id }, { $set: { pharmacy_id: null } })
  ]);
  res.json({ message: 'Pharmacy deleted.' });
}));

// ---------- Guides (bilingual, FR-17) ----------
const GUIDE_FIELDS = {
  slug: { type: 'string', required: true, min: 3, max: 60, pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/, patternMessage: 'Use lowercase letters, numbers and dashes.', label: 'URL slug' },
  category: { type: 'string', required: true, min: 3, max: 40, label: 'Category' },
  read_minutes: { type: 'int', required: true, min: 1, max: 60, label: 'Reading time' },
  tone: { type: 'string', oneOf: TONES, default: 'mint' },
  icon: { type: 'string', oneOf: ['capsule', 'file-text', 'shield-check', 'info', 'compare', 'map-pin'], default: 'file-text' },
  title_en: { type: 'string', required: true, min: 5, max: 120, label: 'English title' },
  title_ur: { type: 'string', required: true, min: 3, max: 120, label: 'Urdu title' },
  excerpt_en: { type: 'string', required: true, min: 10, max: 300, label: 'English summary' },
  excerpt_ur: { type: 'string', required: true, min: 5, max: 300, label: 'Urdu summary' },
  body_en: { type: 'string', required: true, min: 30, max: 12000, label: 'English article' },
  body_ur: { type: 'string', required: true, min: 20, max: 12000, label: 'Urdu article' },
  published: { type: 'bool', default: true }
};
const guideDoc = (d) => ({
  slug: d.slug, category: d.category.toUpperCase(), read_minutes: d.read_minutes, tone: d.tone, icon: d.icon,
  title_en: d.title_en, title_ur: d.title_ur, excerpt_en: d.excerpt_en, excerpt_ur: d.excerpt_ur,
  body_en: d.body_en, body_ur: d.body_ur, published: Boolean(d.published)
});

router.get('/guides', ah(async (_req, res) => res.json({ guides: await q.many('guides', {}, { sort: { created_at: -1, id: -1 } }) })));

router.post('/guides', ah(async (req, res) => {
  const d = validate(req.body, GUIDE_FIELDS);
  if (await q.exists('guides', { slug: d.slug })) throw new HttpError(409, 'That URL slug is already used.', { slug: 'Slug already used.' });
  await q.insert('guides', { ...guideDoc(d), updated_at: nowIso() });
  res.status(201).json({ message: 'Guide published.' });
}));

router.put('/guides/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  const d = validate(req.body, GUIDE_FIELDS);
  if (await q.exists('guides', { slug: d.slug, id: { $ne: id } })) throw new HttpError(409, 'That URL slug is already used.', { slug: 'Slug already used.' });
  const result = await q.update('guides', { id }, { $set: { ...guideDoc(d), updated_at: nowIso() } });
  if (!result.matchedCount) throw new HttpError(404, 'Guide not found.');
  res.json({ message: 'Guide updated.' });
}));

router.delete('/guides/:id', ah(async (req, res) => {
  const result = await q.remove('guides', { id: idParam(req.params.id) });
  if (!result.deletedCount) throw new HttpError(404, 'Guide not found.');
  res.json({ message: 'Guide deleted.' });
}));

// ---------- Users ----------
router.get('/users', ah(async (req, res) => {
  const p = pageParams(req.query);
  const filter = p.q ? { $or: [{ name: containsCi(p.q) }, { email: containsCi(p.q) }] } : {};
  const [total, rows] = await Promise.all([
    q.count('users', filter),
    q.many('users', filter, { sort: { created_at: -1, id: -1 }, skip: (p.page - 1) * PAGE, limit: PAGE, projection: { password_hash: 0 } })
  ]);
  const ids = rows.map((u) => u.id);
  const [pharmacies, stockCounts, overchargeCounts] = await Promise.all([
    byIds('pharmacies', rows.map((u) => u.pharmacy_id), { id: 1, name: 1 }),
    q.aggregate('stock_reports', [{ $match: { user_id: { $in: ids } } }, { $group: { _id: '$user_id', n: { $sum: 1 } } }]),
    q.aggregate('overcharge_reports', [{ $match: { user_id: { $in: ids } } }, { $group: { _id: '$user_id', n: { $sum: 1 } } }])
  ]);
  const s = new Map(stockCounts.map((x) => [x._id, x.n]));
  const o = new Map(overchargeCounts.map((x) => [x._id, x.n]));
  const users = rows.map((u) => ({
    id: u.id, name: u.name, email: u.email, city: u.city, role: u.role, emailVerified: Boolean(u.email_verified), suspended: Boolean(u.suspended),
    createdAt: u.created_at, pharmacy: u.pharmacy_id ? pharmacies.get(u.pharmacy_id)?.name || null : null, reports: (s.get(u.id) || 0) + (o.get(u.id) || 0)
  }));
  res.json({ users, total, page: p.page, pages: Math.max(1, Math.ceil(total / PAGE)) });
}));

router.patch('/users/:id', ah(async (req, res) => {
  const id = idParam(req.params.id);
  if (id === req.user.id) throw new HttpError(400, 'You cannot change your own role or status.');
  const target = await q.one('users', { id });
  if (!target) throw new HttpError(404, 'User not found.');
  const d = validate(req.body, {
    role: { type: 'string', oneOf: ['user', 'pharmacist', 'admin'], default: target.role },
    suspended: { type: 'bool', default: Boolean(target.suspended) }
  });
  if (d.role === 'pharmacist' && !target.pharmacy_id) throw new HttpError(400, 'Approve a pharmacist application to link this user to a pharmacy first.');
  await q.update('users', { id }, { $set: { role: d.role, suspended: Boolean(d.suspended) } });
  if (d.suspended) await col('sessions').deleteMany({ user_id: id }); // sign the user out everywhere
  res.json({ message: d.suspended ? 'User suspended and signed out.' : 'User updated.' });
}));

// ---------- Email outbox (audit of OTP and alert emails) ----------
router.get('/emails', ah(async (_req, res) => {
  res.json({ emails: await q.many('email_outbox', {}, { sort: { id: -1 }, limit: 100 }), smtpConfigured: Boolean(config.smtp.host) });
}));

// Helper used by the admin medicine editor
router.get('/medicines/:id/equivalents', ah(async (req, res) => {
  const m = await q.one('medicines', { id: idParam(req.params.id) });
  if (!m) throw new HttpError(404, 'Medicine not found.');
  res.json({ equivalents: await findEquivalents(m) });
}));

export default router;
