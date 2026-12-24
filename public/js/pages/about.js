// About and disclaimer page (kept from the approved design, updated for the live service).
import { t, state } from '../state.js';
import { esc, I, num } from '../ui.js';

export default {
  name: 'about',
  title: () => t('about'),
  view: () => {
    const c = state.meta?.counts || {};
    const rules = state.meta?.rules || {};
    return `<main id="main" tabindex="-1"><section class="about-hero"><div class="container about-layout"><div><span class="eyebrow on-dark">${esc(t('aboutEyebrow'))}</span><h1>${esc(t('aboutTitle'))}</h1><p>${esc(t('aboutText'))}</p><a href="#/search" class="button button-light">${esc(t('explore'))} ${I('arrow', 16)}</a></div><div class="about-decoration" aria-hidden="true"><div class="about-medical-cross">${I('plus', 108)}</div><span>${esc(t('moreClarity'))}<br/>${esc(t('moreConfidence'))}</span></div></div></section>
<section class="section"><div class="container"><div class="section-top"><div><span class="overline">${esc(t('ourApproach'))}</span><h2>${esc(t('approachTitle'))}</h2></div></div><div class="about-values">${[['01', 'problem1Title', 'problem1Text'], ['02', 'problem2Title', 'problem2Text'], ['03', 'problem3Title', 'problem3Text']].map(([n, h, p]) => `<article><span>${n}</span><h3>${esc(t(h))}</h3><p>${esc(t(p))}</p></article>`).join('')}</div>
<div class="stats-grid about-stats">${[[num(c.medicines || 0), t('statMedicines')], [num(c.ingredients || 0), t('statIngredients')], [num(c.pharmacies || 0), t('statPharmacies')], [`${rules.stockHideHours || 72}h`, t('statExpiry')]].map(([n, l]) => `<div class="stat-card"><strong>${esc(n)}</strong><span>${esc(l)}</span></div>`).join('')}</div></div></section>
<section class="section about-disclaimer"><div class="container"><div class="safety-panel"><div class="safety-icon">${I('info', 26)}</div><div><span class="overline">${esc(t('importantDisclaimer'))}</span><h2>${esc(t('disclaimerTitle'))}</h2><p>${esc(t('disclaimerText'))}${state.meta?.sampleData ? ' ' + esc(t('disclaimerSample')) : ''}</p></div></div><div class="about-privacy surface-card"><span class="overline">${esc(t('privacyOver'))}</span><h2>${esc(t('privacyTitle'))}</h2><ul class="check-list">${['privacy1', 'privacy2', 'privacy3', 'privacy4'].map((k) => `<li>${I('check', 17)} ${esc(t(k))}</li>`).join('')}</ul></div></div></section></main>`;
  }
};
