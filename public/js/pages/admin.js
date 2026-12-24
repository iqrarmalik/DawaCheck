// Admin console (FR-10, FR-13, FR-17, NFR-11). The server checks role = admin on every
// /api/admin request; this page only hides the UI from other users.
import { api } from '../api.js';
import { t, on, state, ctl, toast, openModal, closeModal, showFormErrors, busy } from '../state.js';
import { esc, I, breadcrumb, money, fmtDate, options, cityName, fieldError, qs, pager, num, formName, sampleBadge } from '../ui.js';

const SECTIONS = [
  ['overview', 'chart'], ['prices', 'upload'], ['medicines', 'capsule'], ['pharmacists', 'badge'], ['reports', 'shield'],
  ['pharmacies', 'map-pin'], ['guides', 'file-text'], ['users', 'users'], ['emails', 'mail']
];
const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Drops', 'Injection', 'Cream', 'Ointment', 'Gel', 'Inhaler', 'Sachet'];
let csvFile = null;
let csvPreview = null;

const query = () => new URLSearchParams(location.hash.split('?')[1] || '');
const section = () => (location.hash.match(/^#\/admin\/([a-z]+)/) || [])[1] || 'overview';
const go = (changes) => ctl.navigate(`#/admin/${section()}${qs({ ...Object.fromEntries(query()), ...changes })}`);
const cache = {};

// ---------- shared handlers ----------
on('form', 'admin-search', (form, fd) => go({ q: String(fd.get('q') || '').trim(), page: '' }));
on('change', 'admin-filter', (el) => go({ [el.name]: el.value, page: '' }));

async function act(promise, reload = true) {
  const res = await promise;
  toast(res.message || t('done'));
  if (reload) ctl.reload();
}

// CSV price import: preview first, then apply the same file.
on('form', 'csv', (form, fd) => busy(form, async () => {
  const file = fd.get('file');
  if (!file || !file.size) { showFormErrors(form, { message: t('chooseCsv'), fields: { file: t('chooseCsv') } }); return; }
  try {
    csvPreview = await api('/admin/prices/import?mode=preview', { method: 'POST', form: fd });
    csvFile = file;
    ctl.render();
  } catch (err) { showFormErrors(form, err); }
}));
on('change', 'csv-file', (el) => { const label = document.getElementById('csv-name'); if (label) label.textContent = el.files[0]?.name || t('noFileChosen'); });
on('action', 'csv-apply', async () => {
  if (!csvFile) return;
  const fd = new FormData();
  fd.append('file', csvFile);
  const res = await api('/admin/prices/import?mode=apply', { method: 'POST', form: fd });
  csvFile = null; csvPreview = null;
  toast(t('importApplied', { created: res.summary.create, changed: res.summary.priceChange + res.summary.update }));
  ctl.reload();
});
on('action', 'csv-cancel', () => { csvFile = null; csvPreview = null; ctl.render(); });

// Medicines
const medicineForm = (m = {}) => `<span class="overline">${esc(t('admin').toUpperCase())}</span><h2 id="modal-title">${esc(m.id ? t('editMedicine') : t('addMedicine'))}</h2><form data-form="admin-medicine" data-id="${m.id || ''}" class="admin-form" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p><div class="form-grid">${[
  ['brand', t('brand'), m.brand], ['ingredient', t('activeIngredient'), m.ingredient], ['strength', t('strength'), m.strength]
].map(([n, l, v]) => `<div class="form-group"><label for="am-${n}">${esc(l)}</label><input id="am-${n}" name="${n}" value="${esc(v || '')}" required/>${fieldError(n)}</div>`).join('')}<div class="form-group"><label for="am-form">${esc(t('dosageForm'))}</label><select id="am-form" name="form">${options(FORMS.map((f) => [f, formName(f)]), m.form || 'Tablet')}</select></div><div class="form-group"><label for="am-pack">${esc(t('packSize'))}</label><input id="am-pack" name="pack_size" type="number" step="0.1" min="0.1" value="${esc(m.packSize || '')}" required/>${fieldError('pack_size')}</div><div class="form-group"><label for="am-mrp">${esc(t('mrpRs'))}</label><input id="am-mrp" name="mrp" type="number" step="0.01" min="0.01" value="${esc(m.mrp || '')}" required/>${fieldError('mrp')}</div><div class="form-group"><label for="am-maker">${esc(t('manufacturer'))}</label><input id="am-maker" name="manufacturer" value="${esc(m.manufacturer || '')}" required/>${fieldError('manufacturer')}</div><div class="form-group"><label for="am-cat">${esc(t('category'))}</label><input id="am-cat" name="category" value="${esc(m.category || '')}"/></div><div class="form-group full"><label for="am-source">${esc(t('mrpSource'))}</label><input id="am-source" name="price_source" value="${esc(m.isSample ? '' : m.priceSource || '')}" placeholder="DRAP SRO ..." required/>${fieldError('price_source')}</div><div class="form-group"><label for="am-date">${esc(t('priceDate'))}</label><input id="am-date" name="price_date" type="date" max="${new Date().toISOString().slice(0, 10)}" value="${esc(m.isSample ? new Date().toISOString().slice(0, 10) : m.priceUpdated || new Date().toISOString().slice(0, 10))}" required/>${fieldError('price_date')}</div><label class="toggle form-group"><input type="checkbox" name="nti" ${m.nti ? 'checked' : ''}/><span>${esc(t('ntiCheckbox'))}</span></label></div><button class="button button-primary" type="submit">${esc(t('save'))}</button></form>`;
on('action', 'medicine-new', () => openModal({ kind: 'custom', wide: true, html: medicineForm() }));
on('action', 'medicine-edit', (el) => openModal({ kind: 'custom', wide: true, html: medicineForm(cache.medicines.find((m) => m.id === Number(el.dataset.id))) }));
on('action', 'medicine-delete', async (el) => { if (confirm(t('confirmDelete', { name: el.dataset.name }))) await act(api(`/admin/medicines/${el.dataset.id}`, { method: 'DELETE' })); });
on('form', 'admin-medicine', (form, fd) => busy(form, async () => {
  const body = Object.fromEntries(fd);
  body.nti = fd.get('nti') === 'on';
  try {
    const res = await api(form.dataset.id ? `/admin/medicines/${form.dataset.id}` : '/admin/medicines', { method: form.dataset.id ? 'PUT' : 'POST', body });
    closeModal(); toast(res.message); ctl.reload();
  } catch (err) { showFormErrors(form, err); }
}));

// Pharmacist applications
on('action', 'application', async (el) => {
  const note = el.dataset.decision === 'reject' ? prompt(t('rejectReason')) : '';
  if (note === null) return;
  await act(api(`/admin/pharmacist-applications/${el.dataset.id}/decision`, { method: 'POST', body: { decision: el.dataset.decision, note } }));
});

// Reports
on('action', 'overcharge-decision', (el) => act(api(`/admin/overcharge-reports/${el.dataset.id}/decision`, { method: 'POST', body: { decision: el.dataset.decision } })));
on('action', 'stock-moderate', (el) => act(api(`/admin/stock-reports/${el.dataset.id}/moderate`, { method: 'POST', body: { action: el.dataset.mod } })));

// Pharmacies
const pharmacyForm = (p = {}) => `<span class="overline">${esc(t('admin').toUpperCase())}</span><h2 id="modal-title">${esc(p.id ? t('editPharmacy') : t('addPharmacy'))}</h2><form data-form="admin-pharmacy" data-id="${p.id || ''}" class="admin-form" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p><div class="form-grid"><div class="form-group full"><label for="ap-name">${esc(t('name'))}</label><input id="ap-name" name="name" value="${esc(p.name || '')}" required/>${fieldError('name')}</div><div class="form-group"><label for="ap-city">${esc(t('city'))}</label><select id="ap-city" name="city">${options((state.meta?.cities || []).map((c) => [c, cityName(c)]), p.city || 'Islamabad')}</select></div><div class="form-group"><label for="ap-area">${esc(t('area'))}</label><input id="ap-area" name="area" value="${esc(p.area || '')}" required/>${fieldError('area')}</div><div class="form-group full"><label for="ap-address">${esc(t('address'))}</label><input id="ap-address" name="address" value="${esc(p.address || '')}"/></div><div class="form-group"><label for="ap-lat">${esc(t('latitude'))}</label><input id="ap-lat" name="lat" type="number" step="0.000001" value="${esc(p.lat ?? '')}" required/>${fieldError('lat')}</div><div class="form-group"><label for="ap-lng">${esc(t('longitude'))}</label><input id="ap-lng" name="lng" type="number" step="0.000001" value="${esc(p.lng ?? '')}" required/>${fieldError('lng')}</div><p class="input-help full">${esc(t('coordsHelp'))}</p><label class="toggle form-group"><input type="checkbox" name="verified" ${p.id && !p.verified ? '' : 'checked'}/><span>${esc(t('locationVerified'))}</span></label></div><button class="button button-primary" type="submit">${esc(t('save'))}</button></form>`;
on('action', 'pharmacy-new', () => openModal({ kind: 'custom', wide: true, html: pharmacyForm() }));
on('action', 'pharmacy-edit', (el) => openModal({ kind: 'custom', wide: true, html: pharmacyForm(cache.pharmacies.find((p) => p.id === Number(el.dataset.id))) }));
on('action', 'pharmacy-delete', async (el) => { if (confirm(t('confirmDelete', { name: el.dataset.name }))) await act(api(`/admin/pharmacies/${el.dataset.id}`, { method: 'DELETE' })); });
on('form', 'admin-pharmacy', (form, fd) => busy(form, async () => {
  const body = Object.fromEntries(fd);
  body.verified = fd.get('verified') === 'on';
  try {
    const res = await api(form.dataset.id ? `/admin/pharmacies/${form.dataset.id}` : '/admin/pharmacies', { method: form.dataset.id ? 'PUT' : 'POST', body });
    closeModal(); toast(res.message); ctl.reload();
  } catch (err) { showFormErrors(form, err); }
}));

// Guides (bilingual)
const guideForm = (g = {}) => `<span class="overline">${esc(t('admin').toUpperCase())}</span><h2 id="modal-title">${esc(g.id ? t('editGuide') : t('addGuide'))}</h2><form data-form="admin-guide" data-id="${g.id || ''}" class="admin-form" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p><div class="form-grid"><div class="form-group"><label for="ag-slug">${esc(t('urlSlug'))}</label><input id="ag-slug" name="slug" value="${esc(g.slug || '')}" required pattern="[a-z0-9-]+"/>${fieldError('slug')}</div><div class="form-group"><label for="ag-cat">${esc(t('category'))}</label><input id="ag-cat" name="category" value="${esc(g.category || '')}" required/>${fieldError('category')}</div><div class="form-group"><label for="ag-min">${esc(t('readingMinutes'))}</label><input id="ag-min" name="read_minutes" type="number" min="1" max="60" value="${esc(g.read_minutes || 3)}" required/></div><div class="form-group"><label for="ag-tone">${esc(t('colour'))}</label><select id="ag-tone" name="tone">${options(['mint', 'peach', 'blue', 'violet'].map((x) => [x, x]), g.tone || 'mint')}</select></div><div class="form-group"><label for="ag-icon">${esc(t('icon'))}</label><select id="ag-icon" name="icon">${options(['capsule', 'file-text', 'shield-check', 'info', 'compare', 'map-pin'].map((x) => [x, x]), g.icon || 'file-text')}</select></div><label class="toggle form-group"><input type="checkbox" name="published" ${g.id && !g.published ? '' : 'checked'}/><span>${esc(t('published'))}</span></label>${[['title_en', t('titleEn'), 'input', 'ltr'], ['title_ur', t('titleUr'), 'input', 'rtl'], ['excerpt_en', t('excerptEn'), 'textarea', 'ltr'], ['excerpt_ur', t('excerptUr'), 'textarea', 'rtl'], ['body_en', t('bodyEn'), 'body', 'ltr'], ['body_ur', t('bodyUr'), 'body', 'rtl']].map(([n, l, kind, dir]) => `<div class="form-group full"><label for="ag-${n}">${esc(l)}</label>${kind === 'input' ? `<input id="ag-${n}" name="${n}" dir="${dir}" value="${esc(g[n] || '')}" required/>` : `<textarea id="ag-${n}" name="${n}" dir="${dir}" rows="${kind === 'body' ? 8 : 2}" required>${esc(g[n] || '')}</textarea>`}${kind === 'body' ? `<small class="input-help">${esc(t('paragraphHelp'))}</small>` : ''}${fieldError(n)}</div>`).join('')}</div><button class="button button-primary" type="submit">${esc(t('save'))}</button></form>`;
on('action', 'guide-new', () => openModal({ kind: 'custom', wide: true, html: guideForm() }));
on('action', 'guide-edit', (el) => openModal({ kind: 'custom', wide: true, html: guideForm(cache.guides.find((g) => g.id === Number(el.dataset.id))) }));
on('action', 'guide-delete', async (el) => { if (confirm(t('confirmDelete', { name: el.dataset.name }))) await act(api(`/admin/guides/${el.dataset.id}`, { method: 'DELETE' })); });
on('form', 'admin-guide', (form, fd) => busy(form, async () => {
  const body = Object.fromEntries(fd);
  body.published = fd.get('published') === 'on';
  try {
    const res = await api(form.dataset.id ? `/admin/guides/${form.dataset.id}` : '/admin/guides', { method: form.dataset.id ? 'PUT' : 'POST', body });
    closeModal(); toast(res.message); ctl.reload();
  } catch (err) { showFormErrors(form, err); }
}));

// Users
on('change', 'user-role', async (el) => {
  try { await act(api(`/admin/users/${el.dataset.id}`, { method: 'PATCH', body: { role: el.value } })); } catch (err) { toast(err.message, 'error'); ctl.reload(); }
});
on('action', 'user-suspend', (el) => act(api(`/admin/users/${el.dataset.id}`, { method: 'PATCH', body: { suspended: el.dataset.suspend === 'true' } })));

// ---------- section views ----------
const searchBox = (q, placeholder) => `<form class="admin-search" data-form="admin-search" role="search"><label class="sr-only" for="admin-q">${esc(placeholder)}</label><input id="admin-q" name="q" type="search" value="${esc(q || '')}" placeholder="${esc(placeholder)}"/><button class="button button-outline" type="submit">${I('search', 15)} ${esc(t('search'))}</button></form>`;
const tabs = (name, current, values) => `<div class="seg-tabs" role="group">${values.map((v) => `<a class="${v === current ? 'active' : ''}" ${v === current ? 'aria-current="true"' : ''} href="#/admin/${section()}${qs({ ...Object.fromEntries(query()), [name]: v, page: '' })}">${esc(t('state_' + v))}</a>`).join('')}</div>`;
const yesNo = (v) => (v ? t('yes') : t('no'));

const views = {
  overview: (d) => `<div class="stats-grid">${[
    [num(d.counts.medicines), t('medicinesInDb')], [num(d.counts.currentPrices), t('currentPrices')], [num(d.counts.outdatedPrices), t('outdatedPrices')], [num(d.counts.pharmacies), t('pharmaciesOnMap')],
    [num(d.counts.users), t('verifiedUsers')], [num(d.counts.activeStockReports), t('activeStock')], [num(d.counts.pendingOvercharge), t('pendingOvercharge')], [num(d.counts.pendingApplications), t('pendingApplications')]
  ].map(([n, l]) => `<div class="stat-card"><strong>${esc(n)}</strong><span>${esc(l)}</span></div>`).join('')}</div>
<section class="surface-card"><span class="overline">${esc(t('successCriteria'))}</span><h2 class="card-h2">${esc(t('successTitle'))}</h2><div class="compare-table-wrap"><table class="compare-table"><thead><tr><th scope="col">${esc(t('measure'))}</th><th scope="col">${esc(t('target'))}</th><th scope="col">${esc(t('current'))}</th></tr></thead><tbody>${[
    [t('scMedicines'), '500+', num(d.counts.currentPrices)],
    [t('scHitRate'), '≥ 85%', d.success.searchHitRate === null ? '—' : `${d.success.searchHitRate}% (${num(d.success.searches)})`],
    [t('scEquivalents'), '≥ 60%', `${d.success.medicinesWithEquivalentPercent}%`],
    [t('scUsers'), '300+', num(d.counts.users)],
    [t('scStockReports'), '1,000+', num(d.counts.totalStockReports)],
    [t('scSpeed'), '< 1000 ms', `${d.success.avgSearchMs} ms (p95 ${d.success.p95SearchMs} ms)`],
    [t('scRating'), '≥ 4 / 5', d.success.avgRating ? `${d.success.avgRating} (${d.success.ratings})` : '—']
  ].map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td><strong>${esc(c)}</strong></td></tr>`).join('')}</tbody></table></div></section>`,

  prices: (d) => `<div class="admin-grid"><section class="surface-card"><span class="overline">${esc(t('monthlyPriceSync'))}</span><h2>${esc(t('csvTitle'))}</h2><p>${esc(t('csvText'))}</p><form data-form="csv" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p><label class="upload-zone" for="csv-file">${I('upload', 28)}<strong id="csv-name">${esc(csvFile?.name || t('selectCsv'))}</strong><span>${esc(t('csvLimits'))}</span></label><input id="csv-file" class="sr-only" name="file" type="file" accept=".csv,text/csv" data-change="csv-file"/>${fieldError('file')}<button class="button button-primary" type="submit">${I('eye', 15)} ${esc(t('previewImport'))}</button></form><div class="csv-links"><a class="text-link" href="/api/admin/prices/template.csv">${I('download', 15)} ${esc(t('downloadTemplate'))}</a><a class="text-link" href="/api/admin/prices/export.csv">${I('download', 15)} ${esc(t('exportPrices'))}</a></div></section><section class="surface-card"><span class="overline">${esc(t('csvColumns'))}</span><h2>${esc(t('csvFormat'))}</h2><ul class="check-list small">${['csvCol1', 'csvCol2', 'csvCol3', 'csvCol4', 'csvCol5'].map((k) => `<li>${I('check', 15)} ${esc(t(k))}</li>`).join('')}</ul></section></div>
${csvPreview ? `<section class="surface-card csv-preview" aria-live="polite"><div class="card-section-head"><div><span class="overline">${esc(t('previewOver'))}</span><h2>${esc(t('previewTitle', { rows: csvPreview.summary.rows }))}</h2></div><div class="head-actions"><button class="button button-outline" type="button" data-action="csv-cancel">${esc(t('cancel'))}</button><button class="button button-primary" type="button" data-action="csv-apply" ${csvPreview.summary.errors ? 'disabled' : ''}>${I('check', 15)} ${esc(t('applyImport'))}</button></div></div><div class="pill-row">${[['create', csvPreview.summary.create], ['priceChange', csvPreview.summary.priceChange], ['update', csvPreview.summary.update], ['unchanged', csvPreview.summary.unchanged], ['errors', csvPreview.summary.errors]].map(([k, n]) => `<span class="count-pill ${k === 'errors' && n ? 'is-error' : ''}">${esc(t('csv_' + k))}: <strong>${n}</strong></span>`).join('')}</div>${csvPreview.errors.length ? `<h3>${esc(t('rowErrors'))}</h3><ul class="error-list">${csvPreview.errors.map((e) => `<li>${esc(t('lineN', { n: e.line }))} ${esc(e.brand)}: ${esc(e.messages.join(' '))}</li>`).join('')}</ul>` : ''}${csvPreview.changes.length ? `<div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>${esc(t('line'))}</th><th>${esc(t('action'))}</th><th>${esc(t('medicine'))}</th><th>${esc(t('oldMrp'))}</th><th>${esc(t('newMrp'))}</th></tr></thead><tbody>${csvPreview.changes.map((c) => `<tr><td>${c.line}</td><td><span class="state-chip state-${esc(c.action)}">${esc(t('csv_' + (c.action === 'price-change' ? 'priceChange' : c.action)))}</span></td><td>${esc(c.brand)} <small>${esc(c.strength)} ${esc(c.form)}</small></td><td>${c.oldMrp ? money(c.oldMrp) : '—'}</td><td><strong>${money(c.newMrp)}</strong></td></tr>`).join('')}</tbody></table></div>` : ''}</section>` : ''}
<section class="surface-card"><h2 class="card-h2">${esc(t('recentImports'))}</h2>${d.recentImports.length ? d.recentImports.map((i) => `<div class="history-row"><span>${I('file', 16)} <strong>${esc(i.filename)}</strong></span><span>${esc(t('importSummary', { rows: i.rows_total, created: i.created, updated: i.updated }))}</span><span>${esc(i.admin || '')}</span><small>${esc(fmtDate(i.created_at))}</small></div>`).join('') : `<p class="small-empty">${esc(t('noImports'))}</p>`}</section>`,

  medicines: (d, q) => { cache.medicines = d.medicines; return `<div class="admin-toolbar">${searchBox(q.get('q'), t('searchMedicines'))}<button class="button button-primary" type="button" data-action="medicine-new">${I('plus', 15)} ${esc(t('addMedicine'))}</button></div><p class="table-note">${esc(t('resultsCount', { n: num(d.total) }))}</p><div class="surface-card table-card"><div class="compare-table-wrap"><table class="compare-table admin-table"><thead><tr><th>${esc(t('medicine'))}</th><th>${esc(t('activeIngredient'))}</th><th>MRP</th><th>${esc(t('priceUpdated'))}</th><th><span class="sr-only">${esc(t('actions'))}</span></th></tr></thead><tbody>${d.medicines.map((m) => `<tr><td><a href="#/medicine/${esc(m.slug)}"><strong>${esc(m.brand)}</strong></a><small>${esc(m.strength)} · ${esc(formName(m.form))} · ${esc(m.manufacturer)}${m.nti ? ' · NTI' : ''}</small></td><td>${esc(m.ingredient)}</td><td>${money(m.mrp)}</td><td>${esc(fmtDate(m.priceUpdated))}${m.priceOutdated ? ` <span class="state-chip state-rejected">${esc(t('outdated'))}</span>` : ''}${m.isSample ? ` <span class="sample-tag">${esc(t('sampleShort'))}</span>` : ''}</td><td class="row-actions"><button type="button" class="mini-button" data-action="medicine-edit" data-id="${m.id}">${I('edit', 13)} ${esc(t('edit'))}</button><button type="button" class="mini-button danger" data-action="medicine-delete" data-id="${m.id}" data-name="${esc(m.brand)}">${I('trash', 13)}<span class="sr-only">${esc(t('delete'))}</span></button></td></tr>`).join('')}</tbody></table></div></div>${pager(d.page, d.pages, (n) => `#/admin/medicines${qs({ q: q.get('q') || '', page: n })}`)}`; },

  pharmacists: (d, q) => `${tabs('status', q.get('status') || 'pending', ['pending', 'approved', 'rejected'])}${d.applications.length ? d.applications.map((a) => `<div class="surface-card queue-card"><div><strong>${esc(a.name)}</strong> <small>${esc(a.email)}${a.phone ? ` · ${esc(a.phone)}` : ''}</small><p>${I('map-pin', 14)} ${esc(a.pharmacy)}, ${esc(a.area)}, ${esc(cityName(a.city))}</p><p>${esc(t('licenseNumber'))}: <strong>${esc(a.licenseNumber)}</strong> · ${esc(fmtDate(a.createdAt))}</p>${a.adminNote ? `<p class="admin-note">${esc(a.adminNote)}</p>` : ''}</div>${a.status === 'pending' ? `<div class="row-actions"><button type="button" class="button button-primary" data-action="application" data-decision="approve" data-id="${a.id}">${I('check', 15)} ${esc(t('approve'))}</button><button type="button" class="button button-outline" data-action="application" data-decision="reject" data-id="${a.id}">${I('x', 15)} ${esc(t('reject'))}</button></div>` : `<span class="state-chip state-${esc(a.status)}">${esc(t('state_' + a.status))}</span>`}</div>`).join('') : `<div class="dashboard-empty">${I('badge', 27)}<p>${esc(t('nothingHere'))}</p></div>`}`,

  reports: ([over, stock], q) => `<section><h2 class="card-h2">${esc(t('overchargeReports'))}</h2>${tabs('ostatus', q.get('ostatus') || 'pending', ['pending', 'approved', 'rejected'])}${over.reports.length ? over.reports.map((r) => `<div class="surface-card queue-card"><div><strong>${esc(r.brand)}</strong> <small>${esc(r.strength)}</small> ${r.isSample ? `<span class="sample-tag">${esc(t('sampleShort'))}</span>` : ''}<p>${esc(t('paidVsMrp', { paid: money(r.pricePaid), mrp: money(r.mrp) }))} · <strong>+${Math.round(((r.pricePaid - r.mrp) / r.mrp) * 100)}%</strong></p><p>${I('map-pin', 14)} ${esc(r.pharmacy)}, ${esc(r.area)}, ${esc(cityName(r.city))} · ${esc(fmtDate(r.purchaseDate))}</p><p><small>${esc(t('reportedBy', { name: r.reporter, email: r.reporterEmail }))}</small></p>${r.notes ? `<p class="admin-note">${esc(r.notes)}</p>` : ''}</div><div class="row-actions">${r.hasReceipt ? `<a class="button button-outline" href="/api/admin/overcharge-reports/${r.id}/receipt" target="_blank" rel="noopener">${I('eye', 15)} ${esc(t('viewReceipt'))}</a>` : `<span class="muted">${esc(t('noReceipt'))}</span>`}${r.status !== 'approved' ? `<button type="button" class="button button-primary" data-action="overcharge-decision" data-decision="approve" data-id="${r.id}">${I('check', 15)} ${esc(t('approve'))}</button>` : ''}${r.status !== 'rejected' ? `<button type="button" class="button button-outline" data-action="overcharge-decision" data-decision="reject" data-id="${r.id}">${I('x', 15)} ${esc(t('reject'))}</button>` : ''}</div></div>`).join('') : `<p class="small-empty">${esc(t('nothingHere'))}</p>`}${pager(over.page, over.pages, (n) => `#/admin/reports${qs({ ...Object.fromEntries(query()), opage: n })}`)}</section>
<section class="admin-section"><h2 class="card-h2">${esc(t('stockReports'))}</h2>${tabs('sstatus', q.get('sstatus') || 'visible', ['visible', 'removed'])}<div class="surface-card table-card"><div class="compare-table-wrap"><table class="compare-table admin-table"><thead><tr><th>${esc(t('medicine'))}</th><th>${esc(t('pharmacy'))}</th><th>${esc(t('availability'))}</th><th>${esc(t('reporter'))}</th><th>${esc(t('when'))}</th><th><span class="sr-only">${esc(t('actions'))}</span></th></tr></thead><tbody>${stock.reports.map((r) => `<tr><td><strong>${esc(r.brand)}</strong>${r.note ? `<small>${esc(r.note)}</small>` : ''}</td><td>${esc(r.pharmacy)}<small>${esc(cityName(r.city))}</small></td><td>${esc(r.status === 'in' ? t('inStock') : t('outOfStock'))}${r.byPharmacist ? ` ${I('badge', 13)}` : ''}<small>${esc(t('confirmations', { n: r.confirmations }))}</small></td><td>${esc(r.reporter)}<small>${esc(r.reporterEmail)}</small></td><td>${esc(fmtDate(r.createdAt))}</td><td class="row-actions">${r.moderation === 'visible' ? `<button type="button" class="mini-button danger" data-action="stock-moderate" data-mod="remove" data-id="${r.id}">${I('trash', 13)} ${esc(t('remove'))}</button>` : `<button type="button" class="mini-button" data-action="stock-moderate" data-mod="restore" data-id="${r.id}">${I('refresh', 13)} ${esc(t('restore'))}</button>`}</td></tr>`).join('')}</tbody></table></div></div>${pager(stock.page, stock.pages, (n) => `#/admin/reports${qs({ ...Object.fromEntries(query()), spage: n })}`)}</section>`,

  pharmacies: (d, q) => { cache.pharmacies = d.pharmacies; return `<div class="admin-toolbar">${searchBox(q.get('q'), t('searchPharmacies'))}<button class="button button-primary" type="button" data-action="pharmacy-new">${I('plus', 15)} ${esc(t('addPharmacy'))}</button></div><div class="surface-card table-card"><div class="compare-table-wrap"><table class="compare-table admin-table"><thead><tr><th>${esc(t('name'))}</th><th>${esc(t('area'))}</th><th>${esc(t('locationVerified'))}</th><th>${esc(t('reportsCol'))}</th><th><span class="sr-only">${esc(t('actions'))}</span></th></tr></thead><tbody>${d.pharmacies.map((p) => `<tr><td><strong>${esc(p.name)}</strong><small>${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}${p.is_sample ? ` · ${esc(t('sampleShort'))}` : ''}</small></td><td>${esc(p.area)}<small>${esc(cityName(p.city))}</small></td><td>${esc(yesNo(p.verified))}</td><td>${num(p.reports)}<small>${esc(t('pharmacistsN', { n: p.pharmacists }))}</small></td><td class="row-actions"><button type="button" class="mini-button" data-action="pharmacy-edit" data-id="${p.id}">${I('edit', 13)} ${esc(t('edit'))}</button><button type="button" class="mini-button danger" data-action="pharmacy-delete" data-id="${p.id}" data-name="${esc(p.name)}">${I('trash', 13)}<span class="sr-only">${esc(t('delete'))}</span></button></td></tr>`).join('')}</tbody></table></div></div>`; },

  guides: (d) => { cache.guides = d.guides; return `<div class="admin-toolbar"><p>${esc(t('guidesAdminText'))}</p><button class="button button-primary" type="button" data-action="guide-new">${I('plus', 15)} ${esc(t('addGuide'))}</button></div>${d.guides.map((g) => `<div class="surface-card queue-card"><div><strong>${esc(g.title_en)}</strong><p dir="rtl" lang="ur">${esc(g.title_ur)}</p><p><small>${esc(g.category)} · /guide/${esc(g.slug)} · ${esc(g.published ? t('published') : t('draft'))} · ${esc(fmtDate(g.updated_at))}</small></p></div><div class="row-actions"><a class="mini-button" href="#/guide/${esc(g.slug)}">${I('eye', 13)} ${esc(t('view'))}</a><button type="button" class="mini-button" data-action="guide-edit" data-id="${g.id}">${I('edit', 13)} ${esc(t('edit'))}</button><button type="button" class="mini-button danger" data-action="guide-delete" data-id="${g.id}" data-name="${esc(g.title_en)}">${I('trash', 13)}<span class="sr-only">${esc(t('delete'))}</span></button></div></div>`).join('')}`; },

  users: (d, q) => `<div class="admin-toolbar">${searchBox(q.get('q'), t('searchUsers'))}</div><div class="surface-card table-card"><div class="compare-table-wrap"><table class="compare-table admin-table"><thead><tr><th>${esc(t('name'))}</th><th>${esc(t('city'))}</th><th>${esc(t('role'))}</th><th>${esc(t('reportsCol'))}</th><th>${esc(t('status'))}</th><th><span class="sr-only">${esc(t('actions'))}</span></th></tr></thead><tbody>${d.users.map((u) => `<tr><td><strong>${esc(u.name)}</strong><small>${esc(u.email)}${u.emailVerified ? '' : ` · ${esc(t('unverified'))}`}</small></td><td>${esc(cityName(u.city))}${u.pharmacy ? `<small>${esc(u.pharmacy)}</small>` : ''}</td><td>${u.id === state.user.id ? esc(t('role_' + u.role)) : `<label class="sr-only" for="role-${u.id}">${esc(t('role'))}</label><select id="role-${u.id}" class="inline-select" data-change="user-role" data-id="${u.id}">${options(['user', 'pharmacist', 'admin'].map((r) => [r, t('role_' + r)]), u.role)}</select>`}</td><td>${num(u.reports)}</td><td>${u.suspended ? `<span class="state-chip state-rejected">${esc(t('suspended'))}</span>` : `<span class="state-chip state-approved">${esc(t('active'))}</span>`}</td><td class="row-actions">${u.id === state.user.id ? '' : `<button type="button" class="mini-button ${u.suspended ? '' : 'danger'}" data-action="user-suspend" data-id="${u.id}" data-suspend="${!u.suspended}">${esc(u.suspended ? t('reactivate') : t('suspend'))}</button>`}</td></tr>`).join('')}</tbody></table></div></div>${pager(d.page, d.pages, (n) => `#/admin/users${qs({ q: q.get('q') || '', page: n })}`)}`,

  emails: (d) => `<div class="info-strip">${I('mail', 18)} ${esc(d.smtpConfigured ? t('smtpOn') : t('smtpOff'))}</div>${d.emails.length ? d.emails.map((m) => `<details class="surface-card email-card"><summary><span class="state-chip state-${esc(m.status === 'failed' ? 'rejected' : 'approved')}">${esc(m.status)}</span> <strong>${esc(m.subject)}</strong> <small>${esc(m.to_email)} · ${esc(m.kind)} · ${esc(fmtDate(m.created_at))}</small></summary><pre>${esc(m.body)}</pre></details>`).join('') : `<p class="small-empty">${esc(t('nothingHere'))}</p>`}`
};

const loaders = {
  overview: () => api('/admin/overview'),
  prices: () => api('/admin/overview'),
  medicines: (q) => api(`/admin/medicines${qs({ q: q.get('q'), page: q.get('page') })}`),
  pharmacists: (q) => api(`/admin/pharmacist-applications${qs({ status: q.get('status') || 'pending' })}`),
  reports: (q) => Promise.all([
    api(`/admin/overcharge-reports${qs({ status: q.get('ostatus') || 'pending', page: q.get('opage') })}`),
    api(`/admin/stock-reports${qs({ status: q.get('sstatus') || 'visible', page: q.get('spage') })}`)
  ]),
  pharmacies: (q) => api(`/admin/pharmacies${qs({ q: q.get('q') })}`),
  guides: () => api('/admin/guides'),
  users: (q) => api(`/admin/users${qs({ q: q.get('q'), page: q.get('page') })}`),
  emails: () => api('/admin/emails')
};

export default {
  name: 'admin',
  auth: true,
  admin: true,
  title: () => t('admin'),
  load: async ({ params, query: q }) => {
    const name = loaders[params.section] ? params.section : 'overview';
    return { name, data: await loaders[name](q) };
  },
  view: ({ name, data }, { query: q }) => `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding">${breadcrumb([[t('admin'), '#/admin'], [t('admin_' + name)]])}<div class="page-heading"><div><span class="overline">${esc(t('adminOver'))}</span><h1>${esc(t('admin_' + name))}</h1><p>${esc(t('adminIntro_' + name))}</p></div>${state.meta?.sampleData ? sampleBadge() : ''}</div><nav class="admin-nav" aria-label="${esc(t('adminNav'))}">${SECTIONS.map(([s, icon]) => `<a href="#/admin/${s}" class="${s === name ? 'active' : ''}" ${s === name ? 'aria-current="page"' : ''}>${I(icon, 16)} ${esc(t('admin_' + s))}</a>`).join('')}</nav><div class="admin-body">${views[name](data, q)}</div></div></main>`
};
