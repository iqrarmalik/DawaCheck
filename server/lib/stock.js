// Stock report freshness and confidence (FR-07, FR-14).
// A report is "fresh" for 24 hours, "fading" until 72 hours, then hidden.
import { q } from '../db/index.js';
import { config } from '../config.js';

const HOUR = 3600000;

export const cutoffIso = (hours) => new Date(Date.now() - hours * HOUR).toISOString();

export function presentReport(r, viewerId) {
  const ageHours = (Date.now() - Date.parse(r.created_at)) / HOUR;
  return {
    id: r.id,
    status: r.status,
    pharmacyId: r.pharmacy_id,
    medicineId: r.medicine_id,
    medicine: r.brand ? { brand: r.brand, slug: r.slug, strength: r.strength } : undefined,
    createdAt: r.created_at,
    ageMinutes: Math.max(0, Math.round(ageHours * 60)),
    freshness: ageHours < config.stockFadeHours ? 'fresh' : 'fading',
    byPharmacist: Boolean(r.by_pharmacist),
    confirmations: r.confirmations ?? 0,
    // Confidence: 1 for the report itself, +1 per independent confirmation,
    // +2 when it comes from the pharmacy's own verified pharmacist.
    confidence: 1 + (r.confirmations ?? 0) + (r.by_pharmacist ? 2 : 0),
    confirmedByMe: Boolean(r.confirmed_by_me),
    mine: viewerId ? r.user_id === viewerId : false,
    note: r.note || '',
    isSample: Boolean(r.is_sample)
  };
}

/** Latest visible (not removed, under 72h old) report per pharmacy for one medicine. */
export async function latestReportsForMedicine(medicineId, city, viewerId = 0) {
  // Newest visible report per pharmacy; an older report never shows through a newer one.
  const latest = await q.aggregate('stock_reports', [
    { $match: { medicine_id: medicineId, moderation: 'visible' } },
    { $sort: { created_at: -1, id: -1 } },
    { $group: { _id: '$pharmacy_id', report: { $first: '$$ROOT' } } },
    { $replaceRoot: { newRoot: '$report' } },
    { $match: { created_at: { $gte: cutoffIso(config.stockHideHours) } } },
    { $project: { _id: 0 } }
  ]);
  let reports = latest;
  if (city) {
    const inCity = new Set((await q.many('pharmacies', { city }, { projection: { id: 1 } })).map((p) => p.id));
    reports = reports.filter((r) => inCity.has(r.pharmacy_id));
  }
  const ids = reports.map((r) => r.id);
  const counts = ids.length ? await q.aggregate('report_confirmations', [
    { $match: { report_id: { $in: ids } } },
    { $group: { _id: '$report_id', n: { $sum: 1 } } }
  ]) : [];
  const countBy = new Map(counts.map((c) => [c._id, c.n]));
  const mine = viewerId && ids.length
    ? new Set((await q.many('report_confirmations', { report_id: { $in: ids }, user_id: viewerId })).map((c) => c.report_id))
    : new Set();
  return reports
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => presentReport({ ...r, confirmations: countBy.get(r.id) || 0, confirmed_by_me: mine.has(r.id) }, viewerId));
}
