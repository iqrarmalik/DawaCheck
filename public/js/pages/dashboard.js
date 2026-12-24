// Signed-in dashboard: saved medicines with price alerts (FR-11), restock alerts (FR-12),
// report history, profile settings and pharmacist status (FR-13).
import { api } from '../api.js';
import { t, on, state, ctl, toast, savePref, showFormErrors, busy } from '../state.js';
import { esc, I, medal, money, breadcrumb, fmtDate, options, cityName, fieldError, formName } from '../ui.js';

on('action', 'signout', async () => {
  await api('/auth/logout', { method: 'POST' });
  state.user = null;
  toast(t('signedOut'));
  ctl.navigate('#/');
});
on('action', 'unsave', async (el) => {
  await api(`/me/saved/${encodeURIComponent(el.dataset.slug)}`, { method: 'DELETE' });
  toast(t('removedSaved'));
  ctl.reload();
});
on('change', 'price-alerts', async (el) => {
  try {
    await api(`/me/saved/${encodeURIComponent(el.dataset.slug)}`, { method: 'PATCH', body: { priceAlerts: el.checked } });
    toast(el.checked ? t('priceAlertsOn') : t('priceAlertsOff'));
  } catch (err) { el.checked = !el.checked; toast(err.message, 'error'); }
});
on('action', 'remove-restock', async (el) => {
  await api(`/me/restock-alerts/${el.dataset.id}`, { method: 'DELETE' });
  toast(t('restockOff'));
  ctl.reload();
});
on('form', 'profile', (form, fd) => busy(form, async () => {
  try {
    const body = { name: fd.get('name'), phone: fd.get('phone'), city: fd.get('city'), lang: fd.get('lang') };
    const { user } = await api('/me', { method: 'PATCH', body });
    state.user = user;
    state.city = user.city; savePref('city', user.city);
    if (user.lang !== state.lang) { state.lang = user.lang; savePref('lang', user.lang); }
    toast(t('profileSaved'));
    ctl.reload();
  } catch (err) { showFormErrors(form, err); }
}));

const statusLabel = (s) => `<span class="state-chip state-${esc(s)}">${esc(t('state_' + s))}</span>`;

export default {
  name: 'dashboard',
  auth: true,
  authTitle: 'dashboardSignInTitle',
  authText: 'dashboardSignInText',
  title: () => t('dashboard'),
  load: () => api('/me/dashboard'),
  view: (d) => {
    const u = { ...d.user, lang: state.user?.lang || d.user.lang };
    const app = d.application;
    return `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding">${breadcrumb([[t('dashboard')]])}<div class="dashboard-head"><div><span class="overline">${esc(t('yourSpace'))}</span><h1>${esc(t('hello', { name: u.name.split(' ')[0] }))}</h1><p>${esc(u.email)} · ${esc(cityName(u.city))}${u.role !== 'user' ? ` · <span class="role-tag">${esc(t('role_' + u.role))}</span>` : ''}</p></div><div class="head-actions">${u.role === 'admin' ? `<a class="button button-dark" href="#/admin">${I('settings', 16)} ${esc(t('admin'))}</a>` : ''}<button class="button button-outline" type="button" data-action="signout">${esc(t('logout'))} ${I('arrow', 16)}</button></div></div>
<div class="dashboard-stats"><div><span>${I('heart', 20)}</span><strong>${d.saved.length}</strong><small>${esc(t('savedMedicines'))}</small></div><div><span>${I('file', 20)}</span><strong>${d.stockReports.length + d.overchargeReports.length}</strong><small>${esc(t('myReports'))}</small></div><div><span>${I('bell', 20)}</span><strong>${d.saved.filter((s) => s.priceAlerts).length + d.restockAlerts.length}</strong><small>${esc(t('activeAlerts'))}</small></div></div>
<div class="dashboard-layout"><div class="dashboard-main"><section class="surface-card" aria-labelledby="saved-title"><div class="card-section-head"><div><span class="overline">${esc(t('yourList'))}</span><h2 id="saved-title">${esc(t('savedMedicines'))}</h2><p>${esc(t('savedHelp'))}</p></div><a class="text-link" href="#/search">${esc(t('findMedicine'))} ${I('arrow', 15)}</a></div>${d.saved.length ? d.saved.map((m) => `<div class="saved-row">${medal(m)}<div><a href="#/medicine/${esc(m.slug)}"><strong>${esc(m.brand)}</strong></a><span>${esc(m.ingredient)} · ${esc(m.strength)} · ${esc(formName(m.form))} · ${money(m.mrp)}${m.lastChange ? ` <em class="${m.lastChange > 0 ? 'price-up' : 'price-down'}">${m.lastChange > 0 ? '▲' : '▼'} ${money(Math.abs(m.lastChange))}</em>` : ''}</span>${m.cheaper ? `<a class="cheaper-hint" href="#/medicine/${esc(m.cheaper.slug)}">${I('spark', 13)} ${esc(m.cheaper.savingPerMonth ? t('cheaperMonthly', { name: m.cheaper.brand, amount: money(m.cheaper.savingPerMonth) }) : t('cheaperPack', { name: m.cheaper.brand, amount: money(m.cheaper.savingPerPack) }))}</a>` : ''}<label class="toggle"><input type="checkbox" data-change="price-alerts" data-slug="${esc(m.slug)}" ${m.priceAlerts ? 'checked' : ''}/><span>${esc(t('emailPriceAlerts'))}</span></label></div><button class="mini-delete" type="button" data-action="unsave" data-slug="${esc(m.slug)}" aria-label="${esc(t('removeItem', { name: m.brand }))}">${I('x', 17)}</button></div>`).join('') : `<div class="dashboard-empty">${I('heart', 27)}<p>${esc(t('noSaved'))}</p><a href="#/search">${esc(t('exploreDirectory'))} ${I('arrow', 15)}</a></div>`}</section>
<section class="surface-card" aria-labelledby="restock-title"><span class="overline">${esc(t('restockOver'))}</span><h2 id="restock-title" class="card-h2">${esc(t('restockAlerts'))}</h2><p class="card-p">${esc(t('restockHelp'))}</p>${d.restockAlerts.length ? d.restockAlerts.map((a) => `<div class="history-row"><span>${I('bell', 16)} <a href="#/medicine/${esc(a.slug)}?city=${encodeURIComponent(a.city)}"><strong>${esc(a.brand)}</strong> ${esc(a.strength)}</a></span><span>${esc(cityName(a.city))}${a.lastNotifiedAt ? ` · ${esc(t('lastEmailed', { date: fmtDate(a.lastNotifiedAt) }))}` : ''}</span><button type="button" class="mini-button" data-action="remove-restock" data-id="${a.id}">${I('x', 13)} ${esc(t('remove'))}</button></div>`).join('') : `<p class="small-empty">${esc(t('noRestock'))}</p>`}</section>
<section class="surface-card report-history" aria-labelledby="history-title"><h2 id="history-title">${esc(t('myReports'))}</h2>${d.stockReports.length || d.overchargeReports.length ? `${d.stockReports.map((r) => `<div class="history-row"><span>${I('map-pin', 16)} ${esc(r.status === 'in' ? t('reportedIn') : t('reportedOut'))}: <a href="#/medicine/${esc(r.slug)}"><strong>${esc(r.brand)}</strong></a></span><span>${esc(r.pharmacy)}, ${esc(cityName(r.city))} · ${esc(t('confirmations', { n: r.confirmations }))}</span>${statusLabel(r.moderation === 'removed' ? 'removed' : r.expired ? 'expired' : 'live')}<small>${esc(fmtDate(r.createdAt))}</small></div>`).join('')}${d.overchargeReports.map((r) => `<div class="history-row"><span>${I('file', 16)} ${esc(t('overchargeShort'))}: <a href="#/medicine/${esc(r.slug)}"><strong>${esc(r.brand)}</strong></a></span><span>${esc(t('paidVsMrp', { paid: money(r.pricePaid), mrp: money(r.mrp) }))} · ${esc(r.pharmacy)}</span>${statusLabel(r.status)}<small>${esc(fmtDate(r.purchaseDate))}</small></div>`).join('')}` : `<p class="small-empty">${esc(t('noReports'))}</p>`}</section></div>
<div class="dashboard-side"><div class="surface-card"><h3>${esc(t('communityContributions'))}</h3><p>${esc(t('contributeText'))}</p><a class="button button-primary button-block" href="#/report-stock">${I('plus', 16)} ${esc(t('reportStock'))}</a><a class="text-link under-button" href="#/report-overcharge">${esc(t('reportOvercharge'))} ${I('arrow', 15)}</a></div>
<div class="surface-card"><span class="overline">${esc(t('forPharmacists').toUpperCase())}</span>${u.role === 'pharmacist' ? `<h3>${I('badge', 18)} ${esc(t('verifiedPharmacist'))}</h3><p>${esc(t('pharmacistLinked', { pharmacy: u.pharmacy ? `${u.pharmacy.name}, ${u.pharmacy.area}` : '' }))}</p>${u.pharmacy ? `<a class="button button-outline button-block" href="#/report-stock?pharmacy=${u.pharmacy.id}&city=${encodeURIComponent(u.pharmacy.city)}">${I('plus', 16)} ${esc(t('reportForMyPharmacy'))}</a>` : ''}` : app ? `<h3>${esc(t('applicationStatus'))}</h3><p>${esc(app.pharmacy)}, ${esc(app.area)} · ${esc(app.licenseNumber)}</p>${statusLabel(app.status)}${app.adminNote ? `<p class="admin-note">${esc(app.adminNote)}</p>` : ''}${app.status === 'rejected' ? `<a class="text-link under-button" href="#/pharmacist">${esc(t('applyAgain'))} ${I('arrow', 15)}</a>` : ''}` : `<h3>${esc(t('arePharmacist'))}</h3><p>${esc(t('pharmacistPitch'))}</p><a class="button button-outline button-block" href="#/pharmacist">${I('badge', 16)} ${esc(t('applyVerification'))}</a>`}</div>
<div class="surface-card"><h3>${esc(t('profile'))}</h3><form data-form="profile" class="stack-form" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p><label for="p-name">${esc(t('yourName'))}</label><input id="p-name" name="name" value="${esc(u.name)}" required minlength="2" maxlength="70" autocomplete="name"/>${fieldError('name')}<label for="p-phone">${esc(t('phoneOptional'))}</label><input id="p-phone" name="phone" type="tel" value="${esc(u.phone)}" maxlength="20" autocomplete="tel"/>${fieldError('phone')}<label for="p-city">${esc(t('city'))}</label><select id="p-city" name="city">${options((state.meta?.cities || []).map((c) => [c, cityName(c)]), u.city)}</select><label for="p-lang">${esc(t('language'))}</label><select id="p-lang" name="lang">${options([['en', 'English'], ['ur', 'اردو']], u.lang)}</select><button class="button button-outline button-block" type="submit">${esc(t('saveProfile'))}</button></form></div></div></div></div></main>`;
  }
};
