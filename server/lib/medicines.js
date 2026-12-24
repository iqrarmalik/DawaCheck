// Medicine presentation, price-per-unit maths and exact-match equivalents (FR-03, FR-04, NFR-13).
import { q } from '../db/index.js';
import { config } from '../config.js';

const round2 = (n) => Math.round(n * 100) / 100;
const DAY = 86400000;

export function priceAgeDays(dateStr) {
  return Math.max(0, Math.floor((Date.now() - Date.parse(dateStr + 'T00:00:00Z')) / DAY));
}

export function presentMedicine(m) {
  if (!m) return null;
  const age = priceAgeDays(m.price_updated);
  return {
    id: m.id,
    slug: m.slug,
    brand: m.brand,
    ingredient: m.ingredient,
    strength: m.strength,
    form: m.form,
    packSize: m.pack_size,
    unit: m.unit,
    mrp: m.mrp,
    perUnit: round2(m.mrp / m.pack_size),
    manufacturer: m.manufacturer,
    category: m.category,
    nti: Boolean(m.nti),
    priceSource: m.price_source,
    priceUpdated: m.price_updated,
    priceAgeDays: age,
    priceOutdated: age > config.priceStaleDays,
    tone: m.tone,
    isSample: Boolean(m.is_sample)
  };
}

const keyPart = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase();
/** Same ingredient + strength + dosage form (case-insensitive) => equivalent medicines. */
export const matchKey = (m) => [m.ingredient, m.strength, m.form].map(keyPart).join('|');
/** Same brand + strength + dosage form => the same product (must be unique). */
export const nameKey = (m) => [m.brand, m.strength, m.form].map(keyPart).join('|');

/** Medicines with identical ingredient, strength and dosage form, cheapest per unit first. */
export async function findEquivalents(m) {
  const rows = await q.aggregate('medicines', [
    { $match: { match_key: m.match_key || matchKey(m), id: { $ne: m.id } } },
    { $addFields: { per_unit: { $divide: ['$mrp', '$pack_size'] } } },
    { $sort: { per_unit: 1, brand: 1 } },
    { $project: { _id: 0, per_unit: 0 } }
  ]);
  const basePerUnit = m.mrp / m.pack_size;
  return rows.map((row) => {
    const item = presentMedicine(row);
    const perUnitDiff = basePerUnit - item.perUnit;
    // Saving if the same number of units as the current pack were bought as the alternative.
    item.savingPerPack = round2(perUnitDiff * m.pack_size);
    item.savingPercent = Math.round((perUnitDiff / basePerUnit) * 100);
    // Engagement hook from the proposal: monthly saving for one unit a day (tablets/capsules only).
    item.savingPerMonth = ['tablet', 'capsule'].includes(m.unit) ? round2(perUnitDiff * 30) : null;
    return item;
  });
}

/** Number of equivalents for each medicine in the list: Map(id -> count). */
export async function equivalentCounts(medicines) {
  const keys = [...new Set(medicines.map((m) => m.match_key || matchKey(m)))];
  const groups = keys.length ? await q.aggregate('medicines', [
    { $match: { match_key: { $in: keys } } },
    { $group: { _id: '$match_key', n: { $sum: 1 } } }
  ]) : [];
  const byKey = new Map(groups.map((g) => [g._id, g.n]));
  return new Map(medicines.map((m) => [m.id, Math.max(0, (byKey.get(m.match_key || matchKey(m)) || 1) - 1)]));
}

export function unitForForm(form) {
  return {
    Tablet: 'tablet', Capsule: 'capsule', Syrup: 'ml', Suspension: 'ml', Drops: 'ml', Injection: 'vial',
    Cream: 'g', Ointment: 'g', Gel: 'g', Inhaler: 'inhaler', Sachet: 'sachet'
  }[form] || 'unit';
}

export function slugify(...parts) {
  return parts.join(' ').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

export async function uniqueSlug(base) {
  let slug = base || 'medicine';
  let n = 2;
  while (await q.exists('medicines', { slug })) slug = `${base || 'medicine'}-${n++}`;
  return slug;
}
