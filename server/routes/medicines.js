// Medicine search (FR-01, FR-02), autocomplete and detail pages (FR-03 to FR-05).
import { Router } from 'express';
import { q, col, containsCi, startsWithCi, escapeRegex } from '../db/index.js';
import { ah } from '../lib/http.js';
import { validate, HttpError, CITIES } from '../lib/validate.js';
import { presentMedicine, findEquivalents, equivalentCounts } from '../lib/medicines.js';
import { latestReportsForMedicine } from '../lib/stock.js';
import { matchScore } from '../lib/fuzzy.js';

const router = Router();

// Lightweight in-memory index of names for typo-tolerant matching. Rebuilt after admin edits.
let nameIndex = null;
export const invalidateMedicineCache = () => { nameIndex = null; };
const getIndex = async () => (nameIndex ||= await q.many('medicines', {}, {
  projection: { id: 1, slug: 1, brand: 1, ingredient: 1, strength: 1, form: 1, mrp: 1, pack_size: 1 }
}));

async function withCounts(rows) {
  const counts = await equivalentCounts(rows);
  return rows.map((r) => ({ ...presentMedicine(r), equivalents: counts.get(r.id) || 0 }));
}

// GET /api/medicines/suggest?q=para  -> autocomplete, tolerant of spelling mistakes
router.get('/suggest', ah(async (req, res) => {
  const term = String(req.query.q || '').trim().slice(0, 60);
  if (term.length < 2) return res.json({ medicines: [], ingredients: [] });
  const index = await getIndex();
  const scored = index
    .map((m) => ({ m, score: Math.max(matchScore(term, m.brand), matchScore(term, m.ingredient) - 5) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.m.brand.localeCompare(b.m.brand));
  const ingredients = [...new Set(index.filter((m) => matchScore(term, m.ingredient) >= 50).map((m) => m.ingredient))].slice(0, 3);
  res.json({
    medicines: scored.slice(0, 7).map(({ m }) => ({ slug: m.slug, brand: m.brand, ingredient: m.ingredient, strength: m.strength, form: m.form, mrp: m.mrp })),
    ingredients
  });
}));

// GET /api/medicines/facets -> categories and dosage forms for filters
router.get('/facets', ah(async (_req, res) => {
  const [categories, forms, total] = await Promise.all([
    q.aggregate('medicines', [{ $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $project: { _id: 0, name: '$_id', count: 1 } }]),
    q.aggregate('medicines', [{ $group: { _id: '$form', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }, { $project: { _id: 0, name: '$_id', count: 1 } }]),
    q.count('medicines')
  ]);
  res.json({ categories, forms, total });
}));

// GET /api/medicines?q=&by=all|brand|ingredient&category=&form=&sort=relevance|price|name&page=
router.get('/', ah(async (req, res) => {
  const started = performance.now();
  const p = validate(req.query, {
    q: { type: 'string', max: 80 },
    by: { type: 'string', oneOf: ['all', 'brand', 'ingredient'], default: 'all' },
    category: { type: 'string', max: 60 },
    form: { type: 'string', max: 30 },
    sort: { type: 'string', oneOf: ['relevance', 'price', 'name'], default: 'relevance' },
    page: { type: 'int', min: 1, max: 1000, default: 1 },
    limit: { type: 'int', min: 1, max: 60, default: 24 }
  });
  const filters = {};
  if (p.category) filters.category = p.category;
  if (p.form) filters.form = p.form;
  let match = { ...filters };
  if (p.q) {
    const term = containsCi(p.q);
    if (p.by === 'brand') match.brand = term;
    else if (p.by === 'ingredient') match.ingredient = term;
    else match.$or = [{ brand: term }, { ingredient: term }, { category: term }];
  }

  let fuzzy = false;
  let didYouMean = null;
  let total = await q.count('medicines', match);

  // No direct match: fall back to typo-tolerant matching on brand and ingredient names.
  if (p.q && total === 0) {
    const ids = (await getIndex())
      .map((m) => ({ m, score: Math.max(p.by === 'ingredient' ? 0 : matchScore(p.q, m.brand), p.by === 'brand' ? 0 : matchScore(p.q, m.ingredient)) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    if (ids.length) {
      fuzzy = true;
      const best = ids[0].m;
      didYouMean = matchScore(p.q, best.brand) >= matchScore(p.q, best.ingredient) ? best.brand : best.ingredient;
      match = { ...filters, id: { $in: ids.map((x) => x.m.id) } };
      total = await q.count('medicines', match);
    }
  }

  // Relevance: names that start with the search term first, then ingredient matches, then the rest.
  const lead = p.q ? '^' + escapeRegex(fuzzy ? didYouMean : p.q) : null;
  const sort = p.sort === 'price' ? { per_unit: 1, brand: 1 }
    : p.sort === 'name' ? { brand_lc: 1 }
    : p.q ? { rank: 1, brand_lc: 1 }
    : { category: 1, ingredient: 1, per_unit: 1 };
  const rows = total === 0 ? [] : await col('medicines').aggregate([
    { $match: match },
    {
      $addFields: {
        per_unit: { $divide: ['$mrp', '$pack_size'] },
        brand_lc: { $toLower: '$brand' },
        ...(lead ? {
          rank: {
            $switch: {
              branches: [
                { case: { $regexMatch: { input: '$brand', regex: lead, options: 'i' } }, then: 0 },
                { case: { $regexMatch: { input: '$ingredient', regex: lead, options: 'i' } }, then: 1 }
              ],
              default: 2
            }
          }
        } : {})
      }
    },
    { $sort: { ...sort, id: 1 } },
    { $skip: (p.page - 1) * p.limit },
    { $limit: p.limit },
    { $project: { _id: 0, per_unit: 0, brand_lc: 0, rank: 0 } }
  ]).toArray();
  const duration = performance.now() - started;
  if (p.q && p.page === 1) {
    await q.insert('search_logs', { query: p.q.toLowerCase(), results: total, duration_ms: Math.round(duration * 100) / 100 });
  }
  res.set('Server-Timing', `db;dur=${duration.toFixed(1)}`);
  res.json({ results: await withCounts(rows), total, page: p.page, pages: Math.max(1, Math.ceil(total / p.limit)), fuzzy, didYouMean });
}));

// GET /api/medicines/featured -> home page: most-saved medicines (one per category) + hero comparison
router.get('/featured', ah(async (_req, res) => {
  const saves = await q.aggregate('saved_medicines', [
    { $group: { _id: '$medicine_id', n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 60 }
  ]);
  const saveCount = new Map(saves.map((s) => [s._id, s.n]));
  // Candidates: every saved medicine plus the first 60 by id (fills the list when few are saved).
  const [savedMeds, firstMeds] = await Promise.all([
    saves.length ? q.many('medicines', { id: { $in: [...saveCount.keys()] } }) : [],
    q.many('medicines', {}, { sort: { id: 1 }, limit: 60 })
  ]);
  const candidates = [...new Map([...savedMeds, ...firstMeds].map((m) => [m.id, m])).values()];
  const rows = candidates
    .sort((a, b) => (saveCount.get(b.id) || 0) - (saveCount.get(a.id) || 0) || a.id - b.id)
    .slice(0, 60);
  const counts = await equivalentCounts(rows);
  const popular = [];
  for (const r of rows) {
    if (counts.get(r.id) > 0 && !popular.some((p) => p.category === r.category)) popular.push(r);
    if (popular.length === 3) break;
  }
  const hero = popular[0] || rows[0];
  const cheapest = hero ? (await findEquivalents(hero))[0] || null : null;
  res.json({
    popular: await withCounts(popular),
    hero: hero ? { medicine: presentMedicine(hero), cheapest: cheapest && cheapest.savingPerPack > 0 ? cheapest : null } : null
  });
}));

// GET /api/medicines/:slug?city=Lahore
router.get('/:slug', ah(async (req, res) => {
  const row = await q.one('medicines', { slug: String(req.params.slug) });
  if (!row) throw new HttpError(404, 'Medicine not found.');
  const city = CITIES.includes(req.query.city) ? req.query.city : req.user?.city || 'Islamabad';
  const userId = req.user?.id || 0;
  const [equivalents, history, reports] = await Promise.all([
    findEquivalents(row),
    q.many('price_history', { medicine_id: row.id }, { sort: { changed_at: -1, id: -1 }, limit: 6 }),
    latestReportsForMedicine(row.id, city, userId)
  ]);
  const pharmacies = new Map((await q.many('pharmacies', { id: { $in: reports.map((r) => r.pharmacyId) } }, {
    projection: { id: 1, name: 1, area: 1, city: 1, verified: 1 }
  })).map((p) => [p.id, p]));
  const alert = userId ? await q.one('restock_alerts', { user_id: userId, medicine_id: row.id, city }) : null;
  res.json({
    medicine: presentMedicine(row),
    equivalents,
    priceHistory: history.map((h) => ({ oldMrp: h.old_mrp ?? null, newMrp: h.new_mrp, source: h.source, changedAt: h.changed_at })),
    city,
    stock: reports.map((r) => ({ ...r, pharmacy: pharmacies.get(r.pharmacyId) || null })),
    saved: userId ? await q.exists('saved_medicines', { user_id: userId, medicine_id: row.id }) : false,
    restockAlertId: alert?.id ?? null
  });
}));

export default router;
