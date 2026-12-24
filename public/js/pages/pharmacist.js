// Pharmacist verification application (FR-13).
import { api } from '../api.js';
import { t, on, state, ctl, toast, showFormErrors, busy } from '../state.js';
import { esc, I, breadcrumb, options, cityName, fieldError } from '../ui.js';

on('change', 'pharm-city', async (el) => {
  const { pharmacies } = await api(`/pharmacies/options?city=${encodeURIComponent(el.value)}`);
  el.form.querySelector('[name=pharmacyId]').innerHTML = `<option value="">${esc(t('choosePharmacy'))}</option>` + options(pharmacies.map((p) => [p.id, `${p.name} · ${p.area}`]), '');
});

on('form', 'pharmacist', (form, fd) => busy(form, async () => {
  try {
    await api('/me/pharmacist-application', { method: 'POST', body: { pharmacyId: fd.get('pharmacyId'), licenseNumber: fd.get('licenseNumber') } });
    toast(t('applicationSent'));
    ctl.navigate('#/dashboard');
  } catch (err) { showFormErrors(form, err); }
}));

export default {
  name: 'pharmacist',
  auth: true, authTitle: 'pharmacistSignInTitle', authText: 'pharmacistSignInText',
  title: () => t('forPharmacists'),
  load: async () => {
    const [dash, opts] = await Promise.all([api('/me/dashboard'), api(`/pharmacies/options?city=${encodeURIComponent(state.user.city)}`)]);
    return { application: dash.application, user: dash.user, pharmacies: opts.pharmacies };
  },
  view: (d) => {
    const pending = d.application?.status === 'pending';
    const body = d.user.role === 'pharmacist'
      ? `<div class="auth-required compact">${I('badge', 37)}<h2>${esc(t('alreadyVerified'))}</h2><p>${esc(t('pharmacistLinked', { pharmacy: d.user.pharmacy ? `${d.user.pharmacy.name}, ${d.user.pharmacy.area}` : '' }))}</p></div>`
      : pending
        ? `<div class="auth-required compact">${I('clock', 37)}<h2>${esc(t('applicationPending'))}</h2><p>${esc(t('applicationPendingText', { pharmacy: d.application.pharmacy }))}</p><a class="button button-outline" href="#/dashboard">${esc(t('dashboard'))} ${I('arrow', 16)}</a></div>`
        : `<form data-form="pharmacist" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p><div class="form-grid"><div class="form-group"><label for="ph-city">${esc(t('city'))}</label><select id="ph-city" name="city" data-change="pharm-city">${options((state.meta?.cities || []).map((c) => [c, cityName(c)]), d.user.city)}</select></div><div class="form-group"><label for="ph-pharmacy">${esc(t('yourPharmacy'))} <span aria-hidden="true">*</span></label><select id="ph-pharmacy" name="pharmacyId" required><option value="">${esc(t('choosePharmacy'))}</option>${options(d.pharmacies.map((p) => [p.id, `${p.name} · ${p.area}`]), '')}</select>${fieldError('pharmacyId')}</div><div class="form-group full"><label for="ph-license">${esc(t('licenseNumber'))} <span aria-hidden="true">*</span></label><input id="ph-license" name="licenseNumber" required minlength="4" maxlength="30" placeholder="e.g. PPC-12345" autocomplete="off"/><small class="input-help">${esc(t('licenseHelp'))}</small>${fieldError('licenseNumber')}</div></div><button class="button button-primary" type="submit">${esc(t('submitApplication'))} ${I('arrow', 17)}</button></form>`;
    return `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding form-page">${breadcrumb([[t('forPharmacists')]])}<div class="page-heading"><div><span class="overline">${esc(t('verifiedBadgeOver'))}</span><h1>${esc(t('pharmacistTitle'))}</h1><p>${esc(t('pharmacistIntro'))}</p></div></div><div class="form-layout"><section class="surface-card">${d.application?.status === 'rejected' ? `<div class="form-clarity warn">${I('alert', 18)} ${esc(t('previousRejected'))}${d.application.adminNote ? ` ${esc(d.application.adminNote)}` : ''}</div>` : ''}${body}</section><aside class="form-guidelines"><div class="surface-card"><div class="guide-aside-icon">${I('badge', 24)}</div><h3>${esc(t('howVerificationWorks'))}</h3>${['verifyStep1', 'verifyStep2', 'verifyStep3'].map((k) => `<div class="aside-guideline">${I('check', 17)} ${esc(t(k))}</div>`).join('')}</div></aside></div></div></main>`;
  }
};
