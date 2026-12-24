// Site chrome: notice banner, header navigation, footer and the shared search form.
import { state, t } from './state.js';
import { esc, I } from './ui.js';

function banner() {
  const sample = state.meta?.sampleData;
  return `<div class="prototype-banner"><div class="container banner-inner">${I('info', 14)} <span><strong>${esc(sample ? t('bannerSampleTitle') : t('bannerInfoTitle'))}</strong> ${esc(sample ? t('bannerSampleText') : t('bannerInfoText'))}</span><a href="#/about">${esc(t('learnMore'))} ${I('arrow', 13)}</a></div></div>`;
}

export function header() {
  const r = state.route.name;
  const nav = [['', 'home', r === 'home'], ['search', 'explore', r === 'search' || r === 'medicine'], ['map', 'map', r === 'map'],
    ['guides', 'guides', r === 'guides' || r === 'guide'], ['about', 'about', r === 'about']];
  if (state.user?.role === 'admin') nav.push(['admin', 'admin', r.startsWith('admin')]);
  const links = (cls) => nav.map(([slug, key, active]) => `<a class="${cls} ${active ? 'active' : ''}" href="#/${slug}" ${active ? 'aria-current="page"' : ''}>${esc(t(key))}</a>`).join('');
  const account = state.user
    ? `<a class="nav-signin" href="#/dashboard">${I('user', 16)} ${esc(t('dashboard'))}</a>`
    : `<button class="nav-signin" type="button" data-action="auth" data-step="signin">${I('user', 16)} ${esc(t('signin'))}</button>`;
  return `<a class="skip-link" href="#main" data-action="skip">${esc(t('skipToContent'))}</a>${banner()}<header class="site-header"><div class="container nav-wrap"><a class="brand" href="#/" aria-label="${esc(t('brandHome'))}"><span class="brand-mark">${I('capsule', 22)}</span><span>Dawa<span>Check</span><small>${esc(t('tagline'))}</small></span></a><nav class="desktop-nav" aria-label="${esc(t('mainNav'))}">${links('nav-link')}</nav><div class="nav-actions"><button class="lang-toggle" type="button" data-action="lang" lang="${state.lang === 'en' ? 'ur' : 'en'}" aria-label="${esc(t('switchLanguage'))}">${esc(t('langToggle'))}</button>${account}<button class="mobile-toggle" type="button" data-action="mobile" aria-label="${esc(t('toggleMenu'))}" aria-expanded="${state.mobile}" aria-controls="mobile-nav">${I(state.mobile ? 'x' : 'menu', 23)}</button></div></div>${state.mobile ? `<nav class="mobile-nav" id="mobile-nav" aria-label="${esc(t('mobileNav'))}">${links('')}<a href="#/statistics">${esc(t('cityInsights'))}</a>${state.user ? `<a href="#/dashboard">${esc(t('dashboard'))}</a>` : ''}</nav>` : ''}</header>`;
}

export function footer() {
  return `<footer class="footer"><div class="container"><div class="footer-grid"><div><a class="brand brand-footer" href="#/"><span class="brand-mark">${I('capsule', 22)}</span><span>Dawa<span>Check</span><small>${esc(t('tagline'))}</small></span></a><p>${esc(t('footerAbout'))}</p></div><div><h2 class="footer-heading">${esc(t('footerExplore'))}</h2><a href="#/search">${esc(t('medicineDirectory'))}</a><a href="#/map">${esc(t('map'))}</a><a href="#/guides">${esc(t('helpfulGuides'))}</a><a href="#/statistics">${esc(t('cityInsights'))}</a></div><div><h2 class="footer-heading">DawaCheck</h2><a href="#/about">${esc(t('ourMission'))}</a><a href="#/report-stock">${esc(t('reportStock'))}</a><a href="#/report-overcharge">${esc(t('reportOvercharge'))}</a><a href="#/pharmacist">${esc(t('forPharmacists'))}</a></div><div><h2 class="footer-heading">${esc(t('footerImportant'))}</h2><p>${esc(t('footerDisclaimer'))}</p><a class="footer-source" href="https://www.dra.gov.pk/" target="_blank" rel="noopener noreferrer">${esc(t('drapSite'))} ${I('arrow-up-right', 13)}</a></div></div><div class="footer-bottom"><span>© 2026 DawaCheck · CS344 Web Engineering</span><span>${esc(t('footerMade'))}</span></div></div></footer>`;
}

/** Search form with an accessible autocomplete listbox (filled by app.js). */
export function searchForm(variant = '', value = '', by = 'all') {
  const id = `med-search-${variant || 'default'}`;
  return `<form class="search-field ${variant ? 'search-' + variant : ''}" data-form="search" role="search" autocomplete="off"><label class="sr-only" for="${id}">${esc(t('searchLabel'))}</label>${I('search', 21)}<input id="${id}" name="q" type="search" data-input="suggest" value="${esc(value)}" placeholder="${esc(t('searchPlaceholder'))}" maxlength="80" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" />${by !== 'all' ? `<input type="hidden" name="by" value="${esc(by)}"/>` : ''}<button type="submit">${esc(t('search'))} ${I('arrow', 16)}</button><ul class="suggest-list" id="${id}-list" role="listbox" hidden></ul></form>`;
}
