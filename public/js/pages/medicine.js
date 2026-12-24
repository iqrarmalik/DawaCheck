// Medicine details (design: wireframe 03): regulated price with source/date, exact-match
// equivalents sorted by unit price with savings, safety notices, local stock and alerts.
import { api } from '../api.js';
import { t, on, state, ctl, toast, openModal, savePref } from '../state.js';
import { esc, I, medal, money, breadcrumb, sampleBadge, formName, unitName, categoryName, fmtDate, timeAgo, statusChip, options, cityName, num, qs } from '../ui.js';

const requireUser = (after) => {
  if (state.user) return true;
  state.auth = { step: 'signin', email: '', devCode: '', message: t('signInToContinue'), after };
  openModal({ kind: 'auth' });
  return false;
};

on('action', 'save', async (el) => {
  if (!requireUser(location.hash)) return;
  const saved = el.getAttribute('aria-pressed') === 'true';
  await api(`/me/saved/${encodeURIComponent(el.dataset.slug)}`, { method: saved ? 'DELETE' : 'PUT' });
  toast(saved ? t('removedSaved') : t('addedSaved'));
  ctl.reload();
});

on('action', 'restock-alert', async (el) => {
  if (!requireUser(location.hash)) return;
  if (el.dataset.alertId) {
    await api(`/me/restock-alerts/${el.dataset.alertId}`, { method: 'DELETE' });
    toast(t('restockOff'));
  } else {
    await api('/me/restock-alerts', { method: 'POST', body: { medicine: el.dataset.slug, city: el.dataset.city } });
    toast(t('restockOn', { city: cityName(el.dataset.city) }));
  }
  ctl.reload();
});

on('action', 'confirm-report', async (el) => {
  if (!requireUser(location.hash)) return;
  await api(`/stock-reports/${el.dataset.id}/confirm`, { method: 'POST' });
  toast(t('confirmedThanks'));
  ctl.reload();
});

on('change', 'medicine-city', (el) => {
  state.city = el.value;
  savePref('city', el.value);
  ctl.navigate(`#/medicine/${el.dataset.slug}?city=${encodeURIComponent(el.value)}`);
});

export function stockRow(r, { showPharmacy = true } = {}) {
  return `<div class="stock-row ${r.freshness === 'fading' ? 'is-fading' : ''}"><div class="stock-row-main">${showPharmacy ? `<strong>${esc(r.pharmacy.name)}</strong><span class="pharmacy-area">${I('map-pin', 13)} ${esc(r.pharmacy.area)}, ${esc(cityName(r.pharmacy.city))}</span>` : ''}<span class="stock-row-meta">${statusChip(r.status)} <small>${esc(timeAgo(r.ageMinutes))}${r.freshness === 'fading' ? ` · ${esc(t('fading'))}` : ''}</small>${r.byPharmacist ? `<span class="verified-tag">${I('badge', 13)} ${esc(t('verifiedPharmacist'))}</span>` : ''}${r.isSample ? `<span class="sample-tag">${esc(t('sampleShort'))}</span>` : ''}</span></div><div class="stock-row-side"><span class="confidence" title="${esc(t('confidenceHelp'))}">${I('users', 14)} ${esc(t('confirmations', { n: r.confirmations }))}</span>${!r.mine && !r.confirmedByMe ? `<button type="button" class="mini-button" data-action="confirm-report" data-id="${r.id}">${I('check', 14)} ${esc(t('confirm'))}</button>` : r.confirmedByMe ? `<span class="mini-done">${I('check', 14)} ${esc(t('youConfirmed'))}</span>` : ''}</div></div>`;
}

export default {
  name: 'medicine',
  title: (d) => d?.medicine.brand,
  load: ({ params, query }) => api(`/medicines/${encodeURIComponent(params.slug)}${qs({ city: query.get('city') || state.city })}`),
  view: (d) => {
    const m = d.medicine;
    const eq = d.equivalents;
    const best = eq.find((e) => e.savingPerPack > 0);
    const unit = unitName(m.unit);
    return `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding">${breadcrumb([[t('medicines'), '#/search'], [m.brand]])}
<div class="detail-hero"><div class="detail-art-box">${medal(m, 'large')}<div class="art-caption">${esc(t('artCaption'))}</div></div><div class="detail-main"><div class="detail-eyebrow">${m.isSample ? sampleBadge() : ''} <span>${esc(categoryName(m.category))}</span></div><h1>${esc(m.brand)}</h1><p class="detail-subtitle">${esc(m.ingredient)} · ${esc(m.strength)} · ${esc(formName(m.form))}</p><div class="detail-pills"><span>${I('capsule', 15)} ${esc(formName(m.form))}</span><span>${esc(t('packOfUnits', { n: num(m.packSize), unit }))}</span><span>${esc(m.manufacturer)}</span>${m.nti ? `<span class="pill-warn">${I('alert', 15)} ${esc(t('ntiShort'))}</span>` : ''}</div><div class="detail-price"><div><small>${esc(m.isSample ? t('samplePriceLabel') : t('mrpLabel'))}</small><strong>${money(m.mrp)}</strong><span>${money(m.perUnit)} ${esc(t('perUnit', { unit }))}</span></div><button type="button" class="save-button ${d.saved ? 'saved' : ''}" data-action="save" data-slug="${esc(m.slug)}" aria-pressed="${d.saved}">${I('heart', 19)} ${esc(d.saved ? t('saved') : t('saveMedicine'))}</button></div><div class="detail-datasource ${m.priceOutdated ? 'is-outdated' : ''}">${I(m.priceOutdated ? 'alert' : 'clock', 16)} <span>${esc(t('priceSourceLine', { source: m.priceSource, date: fmtDate(m.priceUpdated), days: m.priceAgeDays }))}${m.priceOutdated ? ` <strong>${esc(t('possiblyOutdated'))}</strong>` : ''}</span></div></div></div>
<div class="detail-columns"><div class="detail-primary"><section class="surface-card" aria-labelledby="compare-title"><div class="card-section-head"><div><span class="overline">${esc(t('compareOptions'))}</span><h2 id="compare-title">${esc(t('compareTitle'))}</h2><p>${esc(t('compareText'))}</p></div><span class="outline-count">${esc(t('foundCount', { n: eq.length }))}</span></div>${eq.length ? `<div class="compare-table-wrap"><table class="compare-table"><caption class="sr-only">${esc(t('compareCaption', { name: m.brand }))}</caption><thead><tr><th scope="col">${esc(t('medicine'))}</th><th scope="col">${esc(t('pricePerUnitCol', { unit }))}</th><th scope="col">${esc(t('packPrice'))}</th><th scope="col">${esc(t('difference'))}</th></tr></thead><tbody><tr class="baseline-row"><td><strong>${esc(m.brand)}</strong><small>${esc(t('currentMedicine'))}</small></td><td>${money(m.perUnit)}</td><td>${money(m.mrp)} <small>${esc(t('packOf', { n: num(m.packSize) }))}</small></td><td><span class="base-label">${esc(t('baseline'))}</span></td></tr>${eq.map((a) => `<tr><td><a href="#/medicine/${esc(a.slug)}"><strong>${esc(a.brand)}</strong></a><small>${esc(a.manufacturer)}${a.isSample ? ` · ${esc(t('sampleShort'))}` : ''}</small></td><td><strong>${money(a.perUnit)}</strong></td><td>${money(a.mrp)} <small>${esc(t('packOf', { n: num(a.packSize) }))}</small></td><td>${a.savingPerPack > 0 ? `<span class="saving-label">${esc(t('saveAmount', { amount: money(a.savingPerPack), pct: a.savingPercent }))}</span>` : a.savingPerPack < 0 ? `<span class="muted">+${money(-a.savingPerPack)} (${-a.savingPercent}%)</span>` : esc(t('samePrice'))}</td></tr>`).join('')}</tbody></table></div><p class="table-note">${esc(t('savingNote', { n: num(m.packSize), unit }))}</p>` : `<div class="no-equivalent">${I('info', 20)} ${esc(t('noEquivalent'))}</div>`}<div class="clinical-warning ${m.nti ? 'is-nti' : ''}" role="note">${I(m.nti ? 'alert' : 'shield-check', 22)}<p><strong>${esc(m.nti ? t('ntiWarningTitle') : t('consultTitle'))}</strong> ${esc(m.nti ? t('ntiWarningText') : t('consultText'))}</p></div></section>
<section class="surface-card info-table-card" aria-labelledby="details-title"><span class="overline">${esc(t('theDetails'))}</span><h2 id="details-title">${esc(t('medicineInformation'))}</h2><div class="spec-grid">${[[t('activeIngredient'), m.ingredient], [t('strength'), m.strength], [t('dosageForm'), formName(m.form)], [t('packSize'), `${num(m.packSize)} ${unit}`], [t('manufacturer'), m.manufacturer], [t('category'), categoryName(m.category)], [t('mrpSource'), m.priceSource], [t('priceUpdated'), `${fmtDate(m.priceUpdated)}${m.priceOutdated ? ` (${t('possiblyOutdated')})` : ''}`]].map(([k, v]) => `<div class="spec"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</div>${d.priceHistory.length ? `<h3 class="history-title">${esc(t('priceHistory'))}</h3><ul class="price-history">${d.priceHistory.map((h) => `<li><span>${esc(fmtDate(h.changedAt))}</span><span>${h.oldMrp ? `${money(h.oldMrp)} → ` : ''}<strong>${money(h.newMrp)}</strong></span><small>${esc(h.source)}</small></li>`).join('')}</ul>` : ''}</section>
<section class="surface-card" aria-labelledby="stock-title"><div class="card-section-head"><div><span class="overline">${esc(t('communityReports'))}</span><h2 id="stock-title">${esc(t('stockNear', { city: cityName(d.city) }))}</h2><p>${esc(t('stockRule'))}</p></div><div class="filter-chip compact-chip"><label for="med-city">${esc(t('city'))}</label><select id="med-city" data-change="medicine-city" data-slug="${esc(m.slug)}">${options((state.meta?.cities || []).map((c) => [c, cityName(c)]), d.city)}</select></div></div>${d.stock.length ? d.stock.slice(0, 6).map((r) => stockRow(r)).join('') : `<div class="no-equivalent">${I('info', 20)} ${esc(t('noStockReports', { city: cityName(d.city) }))}</div>`}<div class="stock-actions"><a class="button button-primary" href="#/report-stock${qs({ medicine: m.slug })}">${I('plus', 16)} ${esc(t('reportStock'))}</a><button type="button" class="button button-outline" data-action="restock-alert" data-slug="${esc(m.slug)}" data-city="${esc(d.city)}" data-alert-id="${d.restockAlertId ?? ''}" aria-pressed="${Boolean(d.restockAlertId)}">${I('bell', 16)} ${esc(d.restockAlertId ? t('restockAlertOn', { city: cityName(d.city) }) : t('restockAlertOff', { city: cityName(d.city) }))}</button></div></section></div>
<aside class="detail-aside"><div class="savings-card"><span class="overline">${esc(t('priceComparison'))}</span><div class="savings-icon">${I('spark', 24)}</div><p>${esc(best ? t('youCouldSave') : t('alreadyCheapest'))}</p><strong>${best ? money(best.savingPerPack) : '—'}</strong><span>${esc(best ? (best.savingPerMonth ? t('perMonthHook', { amount: money(best.savingPerMonth), unit }) : t('perPackHook')) : t('noCheaper'))}</span>${best ? `<a href="#/medicine/${esc(best.slug)}" class="white-link">${esc(t('seeBrand', { name: best.brand }))} ${I('arrow', 16)}</a>` : ''}</div><div class="aside-pharmacies"><h3>${esc(t('needLocally'))}</h3><p>${esc(t('browseReports', { city: cityName(d.city) }))}</p><a class="button button-primary button-block" href="#/map${qs({ medicine: m.slug, city: d.city })}">${I('map-pin', 17)} ${esc(t('viewMap'))}</a><a class="text-link under-button" href="#/report-overcharge${qs({ medicine: m.slug })}">${esc(t('reportOvercharge'))} ${I('arrow', 15)}</a></div><div class="aside-disclaimer">${I('info', 18)}<span>${esc(t('asideDisclaimer'))}</span></div></aside></div></div></main>`;
  }
};
