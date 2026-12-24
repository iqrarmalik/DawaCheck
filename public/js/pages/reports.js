// Report forms: stock availability (FR-07) and overcharging with optional receipt (FR-09).
import { api } from '../api.js';
import { t, on, state, ctl, toast, showFormErrors, clearFormErrors, busy } from '../state.js';
import { esc, I, breadcrumb, options, cityName, fieldError, money, qs } from '../ui.js';
import { medicinePicker } from '../suggest.js';

async function loadForm({ query }) {
  const slug = query.get('medicine');
  const city = query.get('city') || state.user?.city || state.city;
  const [med, opts] = await Promise.all([
    slug ? api(`/medicines/${encodeURIComponent(slug)}`).then((r) => r.medicine).catch(() => null) : null,
    api(`/pharmacies/options?city=${encodeURIComponent(city)}`)
  ]);
  return { med, city, pharmacies: opts.pharmacies, pharmacyId: query.get('pharmacy') || '' };
}

on('change', 'report-city', async (el) => {
  const select = el.form.querySelector('[name=pharmacyId]');
  const { pharmacies } = await api(`/pharmacies/options?city=${encodeURIComponent(el.value)}`);
  select.innerHTML = `<option value="">${esc(t('choosePharmacy'))}</option>` + options(pharmacies.map((p) => [p.id, `${p.name} · ${p.area}`]), '');
});

document.addEventListener('medicine-picked', (e) => {
  const form = e.target.closest('form[data-form="overcharge"]');
  if (!form) return;
  const hint = form.querySelector('#mrp-hint');
  hint.textContent = e.detail ? t('regulatedIs', { price: money(e.detail.mrp) }) : '';
  hint.hidden = !e.detail;
});

const commonFields = (d) => `<div class="form-group full"><label for="report-medicine">${esc(t('medicine'))} <span aria-hidden="true">*</span></label>${medicinePicker({ id: 'report-medicine', slug: d.med?.slug || '', label: d.med ? `${d.med.brand} (${d.med.strength} ${d.med.form})` : '' })}${fieldError('medicine')}</div><div class="form-group"><label for="report-city">${esc(t('city'))} <span aria-hidden="true">*</span></label><select id="report-city" name="city" data-change="report-city">${options((state.meta?.cities || []).map((c) => [c, cityName(c)]), d.city)}</select></div><div class="form-group"><label for="report-pharmacy">${esc(t('pharmacy'))} <span aria-hidden="true">*</span></label><select id="report-pharmacy" name="pharmacyId" required><option value="">${esc(t('choosePharmacy'))}</option>${options(d.pharmacies.map((p) => [p.id, `${p.name} · ${p.area}`]), d.pharmacyId)}</select>${fieldError('pharmacyId')}<small class="input-help">${esc(t('pharmacyMissing'))}</small></div>`;

const guidelines = (items) => `<aside class="form-guidelines"><div class="surface-card"><div class="guide-aside-icon">${I('shield-check', 24)}</div><h3>${esc(t('keepResponsible'))}</h3><p>${esc(t('responsibleText', { n: state.meta?.rules?.reportLimitPerHour || 10 }))}</p>${items.map((k) => `<div class="aside-guideline">${I('check', 17)} ${esc(t(k))}</div>`).join('')}</div></aside>`;

const page = (kind, d, formHtml) => `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding form-page">${breadcrumb([[kind === 'stock' ? t('reportStock') : t('reportOvercharge')]])}<div class="page-heading"><div><span class="overline">${esc(t('communityContribution'))}</span><h1>${esc(kind === 'stock' ? t('stockFormTitle') : t('overchargeFormTitle'))}</h1><p>${esc(kind === 'stock' ? t('stockFormIntro') : t('overchargeFormIntro'))}</p></div></div><div class="form-layout"><section class="surface-card">${formHtml}</section>${guidelines(kind === 'stock' ? ['guideCheckPack', 'guideNoPersonal', 'guideTimestamp'] : ['guideKeepReceipt', 'guideMetadata', 'guideReviewed'])}</div></div></main>`;

on('form', 'stock', (form, fd) => busy(form, async () => {
  clearFormErrors(form);
  try {
    const res = await api('/stock-reports', { method: 'POST', body: { medicine: fd.get('medicine'), pharmacyId: fd.get('pharmacyId'), status: fd.get('status'), note: fd.get('note') } });
    toast(res.byPharmacist ? t('stockThanksPharmacist') : t('stockThanks'));
    ctl.navigate(`#/map${qs({ medicine: fd.get('medicine'), city: fd.get('city') })}`);
  } catch (err) { showFormErrors(form, err); }
}));

on('form', 'overcharge', (form, fd) => busy(form, async () => {
  clearFormErrors(form);
  const file = fd.get('receipt');
  if (file && file.size === 0) fd.delete('receipt');
  if (file && file.size > 4 * 1024 * 1024) { showFormErrors(form, { message: t('fileTooLarge'), fields: { receipt: t('fileTooLarge') } }); return; }
  fd.delete('city');
  try {
    const res = await api('/overcharge-reports', { method: 'POST', form: fd });
    toast(t('overchargeThanks', { amount: money(res.overchargeAmount) }));
    ctl.navigate('#/dashboard');
  } catch (err) { showFormErrors(form, err); }
}));

export const stockReportPage = {
  name: 'report-stock',
  auth: true, authTitle: 'reportSignInTitle', authText: 'reportSignInText',
  title: () => t('reportStock'),
  load: loadForm,
  view: (d) => page('stock', d, `<div class="form-clarity">${I('info', 18)} ${esc(t('stockClarity', { h: state.meta?.rules?.stockHideHours || 72 }))}</div><form data-form="stock" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p><div class="form-grid">${commonFields(d)}<fieldset class="form-group full"><legend>${esc(t('availability'))} <span aria-hidden="true">*</span></legend><div class="choice-options"><label><input type="radio" name="status" value="in" checked/><span class="choice-card">${I('check', 20)} ${esc(t('inStock'))}</span></label><label><input type="radio" name="status" value="out"/><span class="choice-card">${I('x', 20)} ${esc(t('outOfStock'))}</span></label></div>${fieldError('status')}</fieldset><div class="form-group full"><label for="report-note">${esc(t('detailsOptional'))}</label><textarea id="report-note" name="note" maxlength="300" rows="3" placeholder="${esc(t('notePlaceholder'))}"></textarea>${fieldError('note')}</div></div><button class="button button-primary" type="submit">${esc(t('submitReport'))} ${I('arrow', 17)}</button></form>`)
};

export const overchargeReportPage = {
  name: 'report-overcharge',
  auth: true, authTitle: 'reportSignInTitle', authText: 'reportSignInText',
  title: () => t('reportOvercharge'),
  load: loadForm,
  view: (d) => page('overcharge', d, `<div class="form-clarity">${I('info', 18)} ${esc(t('overchargeClarity'))}</div><form data-form="overcharge" novalidate enctype="multipart/form-data"><p class="form-error" role="alert" tabindex="-1" hidden></p><div class="form-grid">${commonFields(d)}<div class="form-group"><label for="paid">${esc(t('pricePaid'))} <span aria-hidden="true">*</span></label><input id="paid" type="number" name="pricePaid" min="1" step="0.01" required inputmode="decimal" placeholder="250"/><small class="input-help" id="mrp-hint" ${d.med ? '' : 'hidden'}>${d.med ? esc(t('regulatedIs', { price: money(d.med.mrp) })) : ''}</small>${fieldError('pricePaid')}</div><div class="form-group"><label for="purchase-date">${esc(t('purchaseDate'))} <span aria-hidden="true">*</span></label><input id="purchase-date" name="purchaseDate" type="date" max="${new Date().toISOString().slice(0, 10)}" value="${new Date().toISOString().slice(0, 10)}" required/>${fieldError('purchaseDate')}</div><div class="form-group full"><label for="receipt">${esc(t('receiptOptional'))}</label><input id="receipt" type="file" name="receipt" accept="image/jpeg,image/png,image/webp"/><small class="input-help">${esc(t('receiptHelp'))}</small>${fieldError('receipt')}</div><div class="form-group full"><label for="report-note">${esc(t('detailsOptional'))}</label><textarea id="report-note" name="notes" maxlength="300" rows="3" placeholder="${esc(t('notePlaceholder'))}"></textarea>${fieldError('notes')}</div></div><button class="button button-primary" type="submit">${esc(t('submitReport'))} ${I('arrow', 17)}</button></form>`)
};
