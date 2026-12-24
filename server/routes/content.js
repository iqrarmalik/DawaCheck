// Public content: site metadata, bilingual guides (FR-17), anonymised statistics (FR-16)
// and the post-search satisfaction feedback used to measure success criteria.
import { Router } from 'express';
import { q, byIds } from '../db/index.js';
import { ah } from '../lib/http.js';
import { validate, HttpError, CITIES } from '../lib/validate.js';
import { cutoffIso } from '../lib/stock.js';
import { ipRateLimit } from '../lib/rateLimit.js';
import { config } from '../config.js';
import { CITY_CENTERS } from './pharmacies.js';

const router = Router();

router.get('/meta', ah(async (_req, res) => {
  const [sample, medicines, pharmacies, ingredients] = await Promise.all([
    q.exists('medicines', { is_sample: true }),
    q.count('medicines'),
    q.count('pharmacies'),
    q.aggregate('medicines', [{ $group: { _id: { $toLower: '$ingredient' } } }, { $count: 'n' }])
  ]);
  res.json({
    cities: CITIES,
    cityCenters: CITY_CENTERS,
    sampleData: sample,
    counts: { medicines, pharmacies, ingredients: ingredients[0]?.n || 0 },
    rules: { stockFadeHours: config.stockFadeHours, stockHideHours: config.stockHideHours, priceStaleDays: config.priceStaleDays, reportLimitPerHour: config.reportLimitPerHour }
  });
}));

const presentGuide = (g, full) => ({
  slug: g.slug, category: g.category, readMinutes: g.read_minutes, tone: g.tone, icon: g.icon,
  title: { en: g.title_en, ur: g.title_ur },
  excerpt: { en: g.excerpt_en, ur: g.excerpt_ur },
  ...(full ? { body: { en: g.body_en.split(/\n\s*\n/), ur: g.body_ur.split(/\n\s*\n/) }, updatedAt: g.updated_at } : {})
});

router.get('/guides', ah(async (_req, res) => {
  const guides = await q.many('guides', { published: true }, { sort: { created_at: 1, id: 1 } });
  res.json({ guides: guides.map((g) => presentGuide(g, false)) });
}));

router.get('/guides/:slug', ah(async (req, res) => {
  const g = await q.one('guides', { slug: String(req.params.slug), published: true });
  if (!g) throw new HttpError(404, 'Guide not found.');
  res.json({ guide: presentGuide(g, true) });
}));

// Joins each report to its pharmacy so results can be grouped by city.
const withPharmacyCity = [
  { $lookup: { from: 'pharmacies', localField: 'pharmacy_id', foreignField: 'id', as: 'pharmacy' } },
  { $unwind: '$pharmacy' }
];

// GET /api/stats -> anonymised, city-level aggregates only (no user or report identities)
router.get('/stats', ah(async (_req, res) => {
  const recent = cutoffIso(config.stockHideHours);
  const [overcharge, stock, shortageRows] = await Promise.all([
    q.aggregate('overcharge_reports', [
      { $match: { status: 'approved' } },
      ...withPharmacyCity,
      {
        $group: {
          _id: '$pharmacy.city', reports: { $sum: 1 },
          avgPercent: { $avg: { $divide: [{ $multiply: [{ $subtract: ['$price_paid', '$mrp_at_time'] }, 100] }, '$mrp_at_time'] } },
          totalExtra: { $sum: { $subtract: ['$price_paid', '$mrp_at_time'] } }
        }
      }
    ]),
    q.aggregate('stock_reports', [
      { $match: { moderation: 'visible', created_at: { $gte: recent } } },
      ...withPharmacyCity,
      {
        $group: {
          _id: '$pharmacy.city',
          inStock: { $sum: { $cond: [{ $eq: ['$status', 'in'] }, 1, 0] } },
          outOfStock: { $sum: { $cond: [{ $eq: ['$status', 'out'] }, 1, 0] } }
        }
      }
    ]),
    q.aggregate('stock_reports', [
      { $match: { moderation: 'visible', status: 'out', created_at: { $gte: recent } } },
      ...withPharmacyCity,
      { $group: { _id: { city: '$pharmacy.city', medicine: '$medicine_id' }, reports: { $sum: 1 } } }
    ])
  ]);
  const meds = await byIds('medicines', shortageRows.map((r) => r._id.medicine));
  const cities = CITIES.map((city) => {
    const o = overcharge.find((r) => r._id === city);
    const s = stock.find((r) => r._id === city);
    const shortages = shortageRows
      .filter((r) => r._id.city === city && meds.has(r._id.medicine))
      .map((r) => { const m = meds.get(r._id.medicine); return { brand: m.brand, slug: m.slug, strength: m.strength, reports: r.reports }; })
      .sort((a, b) => b.reports - a.reports || a.brand.localeCompare(b.brand))
      .slice(0, 5);
    return {
      city,
      overcharge: { reports: o?.reports || 0, avgPercent: Math.round(o?.avgPercent || 0), totalExtra: Math.round(o?.totalExtra || 0) },
      stock: { inStock: s?.inStock || 0, outOfStock: s?.outOfStock || 0 },
      shortages
    };
  });
  // Monthly approved overcharge reports per city for the last 6 months.
  const months = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = 5; i >= 0; i--) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    months.push(m.toISOString().slice(0, 7));
  }
  const monthlyRows = await q.aggregate('overcharge_reports', [
    { $match: { status: 'approved', purchase_date: { $gte: months[0] + '-01' } } },
    ...withPharmacyCity,
    { $group: { _id: { month: { $substrCP: ['$purchase_date', 0, 7] }, city: '$pharmacy.city' }, n: { $sum: 1 } } }
  ]);
  const monthly = months.map((month) => ({
    month,
    counts: Object.fromEntries(CITIES.map((c) => [c, monthlyRows.find((r) => r._id.month === month && r._id.city === c)?.n || 0]))
  }));
  const topSearches = await q.aggregate('search_logs', [
    { $match: { created_at: { $gte: cutoffIso(24 * 30) }, results: { $gt: 0 } } },
    { $group: { _id: '$query', n: { $sum: 1 } } },
    { $sort: { n: -1, _id: 1 } },
    { $limit: 8 },
    { $project: { _id: 0, query: '$_id', n: 1 } }
  ]);
  res.json({ cities, monthly, topSearches, generatedAt: new Date().toISOString() });
}));

const feedbackLimiter = ipRateLimit({ windowMs: 60 * 60 * 1000, max: 30 });
router.post('/feedback', feedbackLimiter, ah(async (req, res) => {
  const data = validate(req.body, {
    rating: { type: 'int', required: true, min: 1, max: 5, label: 'Rating' },
    comment: { type: 'string', max: 300 },
    query: { type: 'string', max: 80 }
  });
  await q.insert('feedback', { rating: data.rating, comment: data.comment || '', query: data.query || '', user_id: req.user?.id || null });
  res.status(201).json({ message: 'Thank you for your feedback!' });
}));

export default router;
