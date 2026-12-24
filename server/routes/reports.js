// Community reports: stock (FR-07), confirmations (FR-14) and overcharging (FR-09).
import { Router } from 'express';
import multer from 'multer';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { q, col } from '../db/index.js';
import { config } from '../config.js';
import { ah } from '../lib/http.js';
import { validate, HttpError, idParam } from '../lib/validate.js';
import { requireAuth } from '../lib/auth.js';
import { cutoffIso } from '../lib/stock.js';
import { notifyRestock } from '../lib/notify.js';
import { stripImageMetadata } from '../lib/images.js';

const router = Router();

const receiptUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 12 },
  fileFilter: (_req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype))
});

/** NFR-08: at most N report submissions per user per hour (stock + overcharge combined). */
export async function enforceReportLimit(userId) {
  const since = cutoffIso(1);
  const recent = { user_id: userId, created_at: { $gte: since } };
  const n = (await q.count('stock_reports', recent)) + (await q.count('overcharge_reports', recent));
  if (n >= config.reportLimitPerHour) {
    throw new HttpError(429, `You can submit up to ${config.reportLimitPerHour} reports per hour. Please try again later.`);
  }
}

async function findMedicine(slug) {
  const m = await q.one('medicines', { slug: String(slug) });
  if (!m) throw new HttpError(400, 'Please choose a medicine from the list.', { medicine: 'Unknown medicine.' });
  return m;
}
async function findPharmacy(id) {
  const p = await q.one('pharmacies', { id });
  if (!p) throw new HttpError(400, 'Please choose a pharmacy from the list.', { pharmacyId: 'Unknown pharmacy.' });
  return p;
}

// POST /api/stock-reports
router.post('/stock-reports', requireAuth, ah(async (req, res) => {
  const data = validate(req.body, {
    medicine: { type: 'string', required: true, max: 90, label: 'Medicine' },
    pharmacyId: { type: 'int', required: true, min: 1, label: 'Pharmacy' },
    status: { type: 'string', required: true, oneOf: ['in', 'out'], label: 'Availability' },
    note: { type: 'string', max: 300, label: 'Details' }
  });
  const medicine = await findMedicine(data.medicine);
  const pharmacy = await findPharmacy(data.pharmacyId);
  await enforceReportLimit(req.user.id);
  const recent = await q.exists('stock_reports', {
    user_id: req.user.id, medicine_id: medicine.id, pharmacy_id: pharmacy.id, status: data.status, created_at: { $gte: cutoffIso(0.5) }
  });
  if (recent) throw new HttpError(409, 'You already sent this report in the last 30 minutes.');
  const byPharmacist = req.user.role === 'pharmacist' && req.user.pharmacy_id === pharmacy.id;
  const report = await q.insert('stock_reports', {
    medicine_id: medicine.id, pharmacy_id: pharmacy.id, user_id: req.user.id, status: data.status,
    note: data.note || '', by_pharmacist: byPharmacist, moderation: 'visible', is_sample: false
  });
  await notifyRestock(report, medicine, pharmacy);
  res.status(201).json({ message: 'Thank you! Your stock report is now on the map.', id: report.id, byPharmacist });
}));

// POST /api/stock-reports/:id/confirm  (another user confirms a report -> higher confidence)
router.post('/stock-reports/:id/confirm', requireAuth, ah(async (req, res) => {
  const id = idParam(req.params.id, 'report');
  const report = await q.one('stock_reports', { id, moderation: 'visible', created_at: { $gte: cutoffIso(config.stockHideHours) } });
  if (!report) throw new HttpError(404, 'This report is no longer active.');
  if (report.user_id === req.user.id) throw new HttpError(400, 'You cannot confirm your own report.');
  // The unique (report_id, user_id) index makes a second confirmation by the same user a no-op.
  const result = await col('report_confirmations').updateOne(
    { report_id: id, user_id: req.user.id },
    { $setOnInsert: { created_at: new Date().toISOString() } },
    { upsert: true }
  );
  if (!result.upsertedCount) throw new HttpError(409, 'You have already confirmed this report.');
  const n = await q.count('report_confirmations', { report_id: id });
  res.status(201).json({ message: 'Thanks for confirming.', confirmations: n });
}));

// POST /api/overcharge-reports (multipart/form-data, optional "receipt" image)
router.post('/overcharge-reports', requireAuth, receiptUpload.single('receipt'), ah(async (req, res) => {
  const data = validate(req.body, {
    medicine: { type: 'string', required: true, max: 90, label: 'Medicine' },
    pharmacyId: { type: 'int', required: true, min: 1, label: 'Pharmacy' },
    pricePaid: { type: 'number', required: true, min: 1, max: 1000000, label: 'Price paid' },
    purchaseDate: { type: 'date', required: true, notFuture: true, maxAgeDays: 365, label: 'Purchase date' },
    notes: { type: 'string', max: 300, label: 'Details' }
  });
  const medicine = await findMedicine(data.medicine);
  const pharmacy = await findPharmacy(data.pharmacyId);
  if (data.pricePaid <= medicine.mrp) {
    throw new HttpError(400, `Rs ${data.pricePaid} is not above the regulated price of Rs ${medicine.mrp} for one pack, so this is not an overcharge.`, {
      pricePaid: `Must be more than the regulated price (Rs ${medicine.mrp}).`
    });
  }
  await enforceReportLimit(req.user.id);

  let receiptFile = null;
  if (req.file) {
    let cleaned;
    try { cleaned = stripImageMetadata(req.file.buffer); } catch {
      throw new HttpError(400, 'The receipt must be a JPEG, PNG or WebP image.', { receipt: 'Unsupported image.' });
    }
    const dir = resolve(config.uploadDir, 'receipts');
    mkdirSync(dir, { recursive: true });
    receiptFile = `${randomUUID()}.${cleaned.ext}`;
    writeFileSync(resolve(dir, receiptFile), cleaned.data);
  }
  const report = await q.insert('overcharge_reports', {
    medicine_id: medicine.id, pharmacy_id: pharmacy.id, user_id: req.user.id, price_paid: data.pricePaid, mrp_at_time: medicine.mrp,
    purchase_date: data.purchaseDate, receipt_file: receiptFile, notes: data.notes || '', status: 'pending',
    reviewed_by: null, reviewed_at: null, is_sample: false
  });
  res.status(201).json({
    message: 'Report received. Our team will review it before it is counted in city statistics.',
    id: report.id,
    overchargeAmount: Math.round((data.pricePaid - medicine.mrp) * 100) / 100
  });
}));

export default router;
