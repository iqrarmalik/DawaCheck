// Signed-in user features: dashboard, profile, saved medicines + price alerts (FR-11),
// restock alerts (FR-12), report history and pharmacist applications (FR-13).
import { Router } from 'express';
import { q, byIds } from '../db/index.js';
import { ah } from '../lib/http.js';
import { validate, HttpError, CITIES, idParam, phoneRule, normalizePhone } from '../lib/validate.js';
import { requireAuth, publicUser } from '../lib/auth.js';
import { presentMedicine, findEquivalents } from '../lib/medicines.js';
import { config } from '../config.js';

const router = Router();
router.use(requireAuth); // mounted at /api/me only

const medicineBySlug = async (slug) => {
  const m = await q.one('medicines', { slug: String(slug) });
  if (!m) throw new HttpError(404, 'Medicine not found.');
  return m;
};

// GET /api/me/dashboard
router.get('/dashboard', ah(async (req, res) => {
  const uid = req.user.id;

  const savedRows = await q.many('saved_medicines', { user_id: uid }, { sort: { created_at: -1 } });
  const savedMeds = await byIds('medicines', savedRows.map((s) => s.medicine_id));
  const saved = [];
  for (const s of savedRows) {
    const m = savedMeds.get(s.medicine_id);
    if (!m) continue;
    // Most recent price change since the medicine was saved (shown as "price went up/down").
    const change = await q.one('price_history', { medicine_id: m.id, old_mrp: { $ne: null }, changed_at: { $gte: s.created_at } }, { sort: { changed_at: -1 } });
    const cheapest = (await findEquivalents(m))[0];
    saved.push({
      ...presentMedicine(m), priceAlerts: Boolean(s.price_alerts), savedAt: s.created_at,
      lastChange: change ? Math.round((change.new_mrp - change.old_mrp) * 100) / 100 : null,
      cheaper: cheapest && cheapest.savingPerPack > 0 ? { slug: cheapest.slug, brand: cheapest.brand, savingPerPack: cheapest.savingPerPack, savingPercent: cheapest.savingPercent, savingPerMonth: cheapest.savingPerMonth } : null
    });
  }

  const alerts = await q.many('restock_alerts', { user_id: uid }, { sort: { created_at: -1 } });
  const alertMeds = await byIds('medicines', alerts.map((a) => a.medicine_id));
  const restockAlerts = alerts.filter((a) => alertMeds.has(a.medicine_id)).map((a) => {
    const m = alertMeds.get(a.medicine_id);
    return { id: a.id, city: a.city, createdAt: a.created_at, lastNotifiedAt: a.last_notified_at || null, slug: m.slug, brand: m.brand, strength: m.strength, form: m.form };
  });

  const stock = await q.many('stock_reports', { user_id: uid }, { sort: { created_at: -1 }, limit: 30 });
  const overcharge = await q.many('overcharge_reports', { user_id: uid }, { sort: { created_at: -1 }, limit: 30 });
  const meds = await byIds('medicines', [...stock, ...overcharge].map((r) => r.medicine_id));
  const pharmacies = await byIds('pharmacies', [...stock, ...overcharge].map((r) => r.pharmacy_id));
  const confirmations = stock.length ? await q.aggregate('report_confirmations', [
    { $match: { report_id: { $in: stock.map((r) => r.id) } } },
    { $group: { _id: '$report_id', n: { $sum: 1 } } }
  ]) : [];
  const confirmBy = new Map(confirmations.map((c) => [c._id, c.n]));
  const expiredBefore = Date.now() - config.stockHideHours * 3600000;

  const stockReports = stock.filter((r) => meds.has(r.medicine_id) && pharmacies.has(r.pharmacy_id)).map((r) => ({
    id: r.id, status: r.status, createdAt: r.created_at, moderation: r.moderation, byPharmacist: Boolean(r.by_pharmacist),
    brand: meds.get(r.medicine_id).brand, slug: meds.get(r.medicine_id).slug,
    pharmacy: pharmacies.get(r.pharmacy_id).name, city: pharmacies.get(r.pharmacy_id).city,
    confirmations: confirmBy.get(r.id) || 0, expired: Date.parse(r.created_at) < expiredBefore
  }));
  const overchargeReports = overcharge.filter((r) => meds.has(r.medicine_id) && pharmacies.has(r.pharmacy_id)).map((r) => ({
    id: r.id, pricePaid: r.price_paid, mrp: r.mrp_at_time, purchaseDate: r.purchase_date, status: r.status, createdAt: r.created_at,
    hasReceipt: Boolean(r.receipt_file), brand: meds.get(r.medicine_id).brand, slug: meds.get(r.medicine_id).slug,
    pharmacy: pharmacies.get(r.pharmacy_id).name, city: pharmacies.get(r.pharmacy_id).city
  }));

  const app = await q.one('pharmacist_applications', { user_id: uid }, { sort: { id: -1 } });
  const appPharmacy = app ? await q.one('pharmacies', { id: app.pharmacy_id }) : null;
  const application = app && appPharmacy ? {
    id: app.id, status: app.status, licenseNumber: app.license_number, adminNote: app.admin_note || '', createdAt: app.created_at,
    pharmacy: appPharmacy.name, area: appPharmacy.area, city: appPharmacy.city
  } : null;

  res.json({ user: await publicUser(req.user), saved, restockAlerts, stockReports, overchargeReports, application });
}));

// PATCH /api/me  (profile: name, phone, city, preferred language)
router.patch('/', ah(async (req, res) => {
  const data = validate(req.body, {
    name: { type: 'string', required: true, min: 2, max: 70, label: 'Name' },
    phone: phoneRule,
    city: { type: 'string', required: true, oneOf: CITIES, label: 'City' },
    lang: { type: 'string', oneOf: ['en', 'ur'], default: req.user.lang }
  });
  data.phone = normalizePhone(data.phone);
  if (data.phone && await q.exists('users', { phone: data.phone, email_verified: true, id: { $ne: req.user.id } })) {
    throw new HttpError(409, 'This phone number is already used by another account.', { phone: 'Phone number already registered.' });
  }
  await q.update('users', { id: req.user.id }, { $set: { name: data.name, phone: data.phone || null, city: data.city, lang: data.lang } });
  res.json({ user: await publicUser({ ...req.user, ...data }), message: 'Profile updated.' });
}));

// PUT /api/me/saved/:slug  -> save (idempotent)
router.put('/saved/:slug', ah(async (req, res) => {
  const m = await medicineBySlug(req.params.slug);
  const n = await q.count('saved_medicines', { user_id: req.user.id });
  if (n >= 100) throw new HttpError(400, 'You can save up to 100 medicines.');
  await q.update('saved_medicines', { user_id: req.user.id, medicine_id: m.id },
    { $setOnInsert: { price_alerts: true, created_at: new Date().toISOString() } }, { upsert: true });
  res.json({ saved: true, message: `${m.brand} saved. We will email you if its price changes.` });
}));

// PATCH /api/me/saved/:slug  { priceAlerts: true|false }
router.patch('/saved/:slug', ah(async (req, res) => {
  const m = await medicineBySlug(req.params.slug);
  const data = validate(req.body, { priceAlerts: { type: 'bool', required: true } });
  const result = await q.update('saved_medicines', { user_id: req.user.id, medicine_id: m.id }, { $set: { price_alerts: data.priceAlerts } });
  if (!result.matchedCount) throw new HttpError(404, 'This medicine is not on your saved list.');
  res.json({ priceAlerts: data.priceAlerts });
}));

// DELETE /api/me/saved/:slug
router.delete('/saved/:slug', ah(async (req, res) => {
  const m = await medicineBySlug(req.params.slug);
  await q.remove('saved_medicines', { user_id: req.user.id, medicine_id: m.id });
  res.json({ saved: false, message: `${m.brand} removed from your list.` });
}));

// POST /api/me/restock-alerts { medicine, city }
router.post('/restock-alerts', ah(async (req, res) => {
  const data = validate(req.body, {
    medicine: { type: 'string', required: true, max: 90 },
    city: { type: 'string', required: true, oneOf: CITIES, label: 'City' }
  });
  const m = await medicineBySlug(data.medicine);
  const n = await q.count('restock_alerts', { user_id: req.user.id });
  if (n >= 50) throw new HttpError(400, 'You can have up to 50 restock alerts.');
  if (!await q.exists('restock_alerts', { user_id: req.user.id, medicine_id: m.id, city: data.city })) {
    try {
      await q.insert('restock_alerts', { user_id: req.user.id, medicine_id: m.id, city: data.city, last_notified_at: null });
    } catch (err) {
      if (err.code !== 11000) throw err; // already exists (double click): nothing to do
    }
  }
  res.status(201).json({ message: `We will email you when ${m.brand} is reported in stock in ${data.city}.` });
}));

// DELETE /api/me/restock-alerts/:id
router.delete('/restock-alerts/:id', ah(async (req, res) => {
  const result = await q.remove('restock_alerts', { id: idParam(req.params.id), user_id: req.user.id });
  if (!result.deletedCount) throw new HttpError(404, 'Alert not found.');
  res.json({ message: 'Restock alert removed.' });
}));

// POST /api/me/pharmacist-application { pharmacyId, licenseNumber }
router.post('/pharmacist-application', ah(async (req, res) => {
  if (req.user.role !== 'user') throw new HttpError(400, 'Your account already has a special role.');
  const data = validate(req.body, {
    pharmacyId: { type: 'int', required: true, min: 1, label: 'Pharmacy' },
    licenseNumber: {
      type: 'string', required: true, min: 4, max: 30, label: 'License number',
      pattern: /^[A-Za-z0-9][A-Za-z0-9/\-. ]+$/, patternMessage: 'Use letters, numbers, slashes or dashes only.'
    }
  });
  if (!await q.exists('pharmacies', { id: data.pharmacyId })) throw new HttpError(400, 'Choose a pharmacy from the list.', { pharmacyId: 'Unknown pharmacy.' });
  if (await q.exists('pharmacist_applications', { user_id: req.user.id, status: 'pending' })) {
    throw new HttpError(409, 'You already have an application waiting for review.');
  }
  await q.insert('pharmacist_applications', {
    user_id: req.user.id, pharmacy_id: data.pharmacyId, license_number: data.licenseNumber.toUpperCase(),
    status: 'pending', admin_note: '', reviewed_by: null, reviewed_at: null
  });
  res.status(201).json({ message: 'Application submitted. An admin will check your license and reply by email.' });
}));

export default router;
