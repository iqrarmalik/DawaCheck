// Pharmacy map data (FR-06): pharmacies in a chosen city or near the user's location,
// each with the latest visible stock report for the selected medicine.
import { Router } from 'express';
import { q } from '../db/index.js';
import { ah } from '../lib/http.js';
import { validate, CITIES, HttpError } from '../lib/validate.js';
import { latestReportsForMedicine } from '../lib/stock.js';

const router = Router();

export const CITY_CENTERS = {
  Islamabad: { lat: 33.6938, lng: 73.0652 },
  Lahore: { lat: 31.5204, lng: 74.3587 },
  Karachi: { lat: 24.8607, lng: 67.0011 }
};

export function distanceKm(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// GET /api/pharmacies?city=Lahore&medicine=slug&status=all|in|out&lat=..&lng=..
router.get('/', ah(async (req, res) => {
  const p = validate(req.query, {
    city: { type: 'string', oneOf: CITIES },
    medicine: { type: 'string', max: 90 },
    status: { type: 'string', oneOf: ['all', 'in', 'out', 'reported'], default: 'all' },
    lat: { type: 'number', min: -90, max: 90 },
    lng: { type: 'number', min: -180, max: 180 }
  });
  const here = p.lat !== null && p.lng !== null ? { lat: p.lat, lng: p.lng } : null;

  // With a location and no explicit city, use the nearest launch city.
  let city = p.city || req.user?.city || 'Islamabad';
  let nearestCity = null;
  if (here) {
    const [closest, km] = Object.entries(CITY_CENTERS).map(([c, ctr]) => [c, distanceKm(here, ctr)]).sort((a, b) => a[1] - b[1])[0];
    nearestCity = km <= 60 ? closest : null;
    if (!p.city && nearestCity) city = nearestCity;
  }

  let medicine = null;
  if (p.medicine) {
    medicine = await q.one('medicines', { slug: p.medicine }, { projection: { id: 1, slug: 1, brand: 1, ingredient: 1, strength: 1, form: 1 } });
    if (!medicine) throw new HttpError(404, 'Medicine not found.');
  }
  const reports = medicine ? await latestReportsForMedicine(medicine.id, city, req.user?.id || 0) : [];
  const byPharmacy = new Map(reports.map((r) => [r.pharmacyId, r]));

  let list = (await q.many('pharmacies', { city }, { sort: { name: 1 } }))
    .map((ph) => ({
      id: ph.id, name: ph.name, city: ph.city, area: ph.area, address: ph.address, lat: ph.lat, lng: ph.lng,
      verified: Boolean(ph.verified), isSample: Boolean(ph.is_sample),
      distanceKm: here ? Math.round(distanceKm(here, ph) * 10) / 10 : null,
      report: byPharmacy.get(ph.id) || null
    }));
  if (p.status === 'in' || p.status === 'out') list = list.filter((ph) => ph.report?.status === p.status);
  if (p.status === 'reported') list = list.filter((ph) => ph.report);

  list.sort((a, b) => {
    if (here) return a.distanceKm - b.distanceKm;
    const ra = a.report ? (a.report.status === 'in' ? 0 : 1) : 2;
    const rb = b.report ? (b.report.status === 'in' ? 0 : 1) : 2;
    return ra - rb || (a.report?.ageMinutes ?? 0) - (b.report?.ageMinutes ?? 0) || a.name.localeCompare(b.name);
  });

  res.json({ city, center: CITY_CENTERS[city], nearestCity, medicine, pharmacies: list });
}));

// GET /api/pharmacies/options?city=Lahore -> compact list for report forms
router.get('/options', ah(async (req, res) => {
  const city = CITIES.includes(req.query.city) ? req.query.city : null;
  const projection = { id: 1, name: 1, area: 1, city: 1 };
  const rows = city
    ? await q.many('pharmacies', { city }, { projection, sort: { name: 1 } })
    : await q.many('pharmacies', {}, { projection, sort: { city: 1, name: 1 } });
  res.json({ pharmacies: rows });
}));

export default router;
