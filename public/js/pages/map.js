// Pharmacy map (design: wireframe 04) using Leaflet + OpenStreetMap tiles.
// Shows pharmacies in a chosen city or near the user, with the latest stock report
// for the selected medicine (fresh < 24h, fading 24-72h, hidden after 72h).
import { api } from '../api.js';
import { t, on, state, ctl, toast, savePref, openModal } from '../state.js';
import { esc, I, breadcrumb, sampleBadge, timeAgo, statusChip, options, cityName, qs } from '../ui.js';
import { medicinePicker } from '../suggest.js';

let L = null;            // Leaflet namespace, loaded on first visit
let mapEl = null;        // persistent map container, re-attached after each render
let map = null;
let markers = null;
let lastFitKey = '';
let selectedId = null;

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  return new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/vendor/leaflet/leaflet.css';
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.src = '/vendor/leaflet/leaflet.js';
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error('Map library failed to load'));
    document.head.appendChild(script);
  });
}

const currentQuery = () => new URLSearchParams(location.hash.split('?')[1] || '');
const go = (changes) => {
  const p = Object.fromEntries(currentQuery());
  ctl.navigate(`#/map${qs({ ...p, ...changes })}`);
};

on('change', 'map-city', (el) => { state.city = el.value; savePref('city', el.value); go({ city: el.value, lat: '', lng: '' }); });
on('change', 'map-status', (el) => go({ status: el.value === 'all' ? '' : el.value }));
on('action', 'select-pharmacy', (el) => { selectedId = Number(el.dataset.id); ctl.render(); });
on('action', 'clear-location', () => go({ lat: '', lng: '' }));
on('action', 'locate', () => {
  if (!navigator.geolocation) { toast(t('noGeolocation'), 'error'); return; }
  toast(t('locating'));
  navigator.geolocation.getCurrentPosition(
    // Rounded to ~100 m: enough to sort pharmacies, without sending an exact position.
    (pos) => go({ lat: pos.coords.latitude.toFixed(3), lng: pos.coords.longitude.toFixed(3), city: '' }),
    () => toast(t('locationDenied'), 'error'),
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
  );
});
on('action', 'map-confirm', async (el) => {
  if (!state.user) { state.auth = { step: 'signin', email: '', devCode: '', message: t('signInToContinue'), after: location.hash }; openModal({ kind: 'auth' }); return; }
  await api(`/stock-reports/${el.dataset.id}/confirm`, { method: 'POST' });
  toast(t('confirmedThanks'));
  ctl.reload();
});
document.addEventListener('medicine-picked', (e) => {
  if (!e.target.closest('#map-filter') || !e.detail) return;
  go({ medicine: e.detail.slug });
});

function markerHtml(ph, active) {
  const cls = ph.report ? (ph.report.status === 'in' ? 'marker-in' : 'marker-out') : 'marker-none';
  return `<span class="map-marker ${cls} ${ph.report?.freshness === 'fading' ? 'marker-fading' : ''} ${active ? 'marker-active' : ''}">${I('map-pin', 20)}</span>`;
}

function reportSummary(ph) {
  if (!ph.report) return `<span class="status none">${esc(t('noRecentReport'))}</span>`;
  const r = ph.report;
  return `${statusChip(r.status, r.freshness === 'fading' ? 'fading' : '')}<small>${esc(timeAgo(r.ageMinutes))}</small>`;
}

export default {
  name: 'map',
  title: () => t('map'),
  load: async ({ query }) => {
    const lat = query.get('lat');
    const lng = query.get('lng');
    const city = query.get('city') || (lat ? '' : state.city);
    const data = await api(`/pharmacies${qs({ city, medicine: query.get('medicine') || '', status: query.get('status') || 'all', lat, lng })}`);
    if (lat && !data.nearestCity) toast(t('outsideCities', { city: cityName(data.city) }));
    if (data.city !== state.city) { state.city = data.city; savePref('city', data.city); }
    if (!data.pharmacies.some((p) => p.id === selectedId)) selectedId = data.pharmacies[0]?.id ?? null;
    return { ...data, status: query.get('status') || 'all', located: Boolean(lat) };
  },
  view: (d) => {
    const active = d.pharmacies.find((p) => p.id === selectedId);
    const medLabel = d.medicine ? `${d.medicine.brand} (${d.medicine.strength})` : '';
    return `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding">${breadcrumb([[t('map')]])}<div class="page-heading"><div><span class="overline">${esc(t('communityStock'))}</span><h1>${esc(t('mapTitle'))}</h1><p>${esc(t('mapIntro'))}</p></div>${d.pharmacies.some((p) => p.isSample) ? sampleBadge() : ''}</div>
<div class="map-filter-bar" id="map-filter"><div class="filter-group"><label for="city">${esc(t('chooseCity'))}</label><select id="city" data-change="map-city">${options((state.meta?.cities || []).map((c) => [c, cityName(c)]), d.city)}</select></div><div class="filter-group filter-medicine"><label for="map-medicine">${esc(t('medicine'))}</label>${medicinePicker({ id: 'map-medicine', slug: d.medicine?.slug || '', label: medLabel, required: false })}</div><div class="filter-group"><label for="stock-filter">${esc(t('reportStatus'))}</label><select id="stock-filter" data-change="map-status" ${d.medicine ? '' : 'disabled'}>${options([['all', t('allPharmacies')], ['in', t('reportedIn')], ['out', t('reportedOut')], ['reported', t('anyReport')]], d.status)}</select></div><div class="filter-group filter-last"><span class="filter-label">${esc(t('nearMe'))}</span>${d.located ? `<button type="button" class="locate-button is-on" data-action="clear-location">${I('x', 15)} ${esc(t('clearLocation'))}</button>` : `<button type="button" class="locate-button" data-action="locate">${I('locate', 15)} ${esc(t('useMyLocation'))}</button>`}</div></div>
${d.medicine ? '' : `<div class="info-strip pick-hint">${I('info', 18)} ${esc(t('pickMedicineHint'))}</div>`}
<div class="map-layout"><div class="map-results"><div class="map-results-title"><h2>${esc(t('pharmaciesIn', { city: cityName(d.city) }))}</h2><span>${esc(t('pharmacyCount', { n: d.pharmacies.length }))}</span></div><div class="map-list">${d.pharmacies.map((p) => `<div class="pharmacy-item ${p.id === selectedId ? 'selected' : ''} ${p.report?.freshness === 'fading' ? 'is-fading' : ''}"><button type="button" class="pharmacy-select" data-action="select-pharmacy" data-id="${p.id}" aria-pressed="${p.id === selectedId}"><span class="pharmacy-row"><strong>${esc(p.name)}</strong>${p.report?.byPharmacist ? `<span class="verified-tag">${I('badge', 12)} ${esc(t('verifiedPharmacist'))}</span>` : ''}</span><span class="pharmacy-area">${I('map-pin', 14)} ${esc(p.area)}${p.distanceKm !== null ? ` · ${esc(t('kmAway', { km: p.distanceKm }))}` : ''}</span>${d.medicine ? `<span class="pharmacy-status">${reportSummary(p)}</span>` : ''}</button></div>`).join('') || `<p class="small-empty">${esc(t('noPharmaciesMatch'))}</p>`}</div><a href="#/report-stock${qs({ medicine: d.medicine?.slug || '', city: d.city })}" class="map-report-link">${I('plus', 16)} ${esc(t('addStockReport'))}</a></div>
<div class="demo-map" id="map-slot" aria-label="${esc(t('mapAria', { city: cityName(d.city) }))}">${active ? `<div class="map-selected" aria-live="polite">${d.medicine ? reportSummary(active) : ''}<strong>${esc(active.name)}</strong><span>${esc(active.area)} · ${esc(cityName(active.city))}${active.distanceKm !== null ? ` · ${esc(t('kmAway', { km: active.distanceKm }))}` : ''}</span>${active.report ? `<small>${esc(t('confirmations', { n: active.report.confirmations }))}${active.report.isSample ? ` · ${esc(t('sampleShort'))}` : ''}</small>` : ''}<div class="map-selected-actions"><a class="mini-button" href="#/report-stock${qs({ medicine: d.medicine?.slug || '', pharmacy: active.id, city: active.city })}">${I('plus', 13)} ${esc(t('reportHere'))}</a>${active.report && !active.report.mine && !active.report.confirmedByMe ? `<button type="button" class="mini-button" data-action="map-confirm" data-id="${active.report.id}">${I('check', 13)} ${esc(t('confirm'))}</button>` : ''}<a class="mini-button" href="https://www.openstreetmap.org/?mlat=${active.lat}&mlon=${active.lng}#map=17/${active.lat}/${active.lng}" target="_blank" rel="noopener noreferrer">${I('arrow-up-right', 13)} ${esc(t('directions'))}</a></div></div>` : ''}<div class="map-legend"><span><i class="legend-dot in"></i> ${esc(t('inStock'))}</span><span><i class="legend-dot out"></i> ${esc(t('outOfStock'))}</span><span><i class="legend-dot none"></i> ${esc(t('noReport'))}</span></div></div></div>
<div class="map-caveat">${I('clock', 19)} <div><strong>${esc(t('freshnessMatters'))}</strong><p>${esc(t('freshnessText'))}</p></div></div></div></main>`;
  },
  mount: async (d) => {
    const slot = document.getElementById('map-slot');
    if (!slot) return;
    try { L = await loadLeaflet(); } catch {
      slot.insertAdjacentHTML('afterbegin', `<p class="map-fallback">${esc(t('mapUnavailable'))}</p>`);
      return;
    }
    if (!document.contains(slot)) return;
    if (!mapEl) {
      mapEl = document.createElement('div');
      mapEl.className = 'leaflet-host';
      map = L.map(mapEl, { scrollWheelZoom: false, zoomControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
      }).addTo(map);
      markers = L.layerGroup().addTo(map);
    }
    slot.prepend(mapEl);
    map.invalidateSize();
    markers.clearLayers();
    for (const ph of d.pharmacies) {
      const marker = L.marker([ph.lat, ph.lng], {
        icon: L.divIcon({ className: 'marker-wrap', html: markerHtml(ph, ph.id === selectedId), iconSize: [40, 40], iconAnchor: [20, 20] }),
        title: ph.name, alt: ph.name, keyboard: true, riseOnHover: true, zIndexOffset: ph.id === selectedId ? 1000 : 0
      });
      marker.on('click', () => { selectedId = ph.id; ctl.render(); });
      markers.addLayer(marker);
    }
    const fitKey = location.hash.replace(/[?&]?$/, '');
    if (fitKey !== lastFitKey) {
      lastFitKey = fitKey;
      const points = d.pharmacies.map((p) => [p.lat, p.lng]);
      const here = currentQuery();
      if (here.get('lat')) points.push([Number(here.get('lat')), Number(here.get('lng'))]);
      if (points.length) map.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
      else map.setView([d.center.lat, d.center.lng], 12);
    }
    const here = currentQuery();
    if (here.get('lat')) {
      L.circleMarker([Number(here.get('lat')), Number(here.get('lng'))], { radius: 8, color: '#12333b', fillColor: '#4da3ff', fillOpacity: 0.9, weight: 3 })
        .bindTooltip(t('youAreHere')).addTo(markers);
    }
  }
};
