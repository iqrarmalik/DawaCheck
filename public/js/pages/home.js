// Home page (design: wireframe 01). Hero search + live comparison drawn from the database.
import { api } from '../api.js';
import { t, state } from '../state.js';
import { esc, I, medal, money, formName, categoryName, num } from '../ui.js';
import { searchForm } from '../layout.js';

function heroVisual(hero) {
  if (!hero) return '';
  const m = hero.medicine;
  const alt = hero.cheapest;
  return `<div class="hero-visual" role="img" aria-label="${esc(t('heroVisualLabel'))}"><div class="hero-glow hero-glow-a"></div><div class="hero-glow hero-glow-b"></div><div class="float-chip float-chip-top">${I('spark', 17)} <span>${esc(t('makeInformed'))}</span></div><div class="illustration-panel"><div class="ill-head"><span class="ill-small-label">${esc(t('medicineOverview'))}</span><span class="tiny-dots">● ● ●</span></div><div class="ill-product">${medal(m)}<div><span class="ill-ingredient">${esc(m.ingredient)} · ${esc(m.strength)}</span><p class="ill-name">${esc(m.brand)}</p><div class="ill-meta">${esc(formName(m.form))} · ${esc(t('packOf', { n: num(m.packSize) }))}</div><div class="ill-price">${money(m.mrp)} <small>${esc(t('regulatedPackPrice'))}</small></div></div></div><div class="ill-rule"></div><div class="ill-result-title">${esc(t('sameIngredientMore'))}</div>${alt ? `<div class="ill-alternative"><span class="mini-circle">${I('check', 14)}</span><div><strong>${esc(alt.brand)}</strong><small>${esc(t('sameStrengthForm'))}</small></div><div class="ill-alt-price"><strong>${money(alt.mrp)}</strong><small>${esc(t('perPack'))}</small></div></div><div class="ill-saving">${I('spark', 16)} <span>${esc(t('potentialSaving'))}</span><strong>${money(alt.savingPerPack)}</strong></div>` : ''}</div><div class="float-chip float-chip-bottom"><span class="float-location">${I('location', 18)}</span><span><strong>${esc(t('findLocally'))}</strong><small>${esc(t('communityAvailability'))}</small></span></div></div>`;
}

export default {
  name: 'home',
  load: () => api('/medicines/featured'),
  view: (data) => {
    const counts = state.meta?.counts || {};
    return `<main id="main" tabindex="-1"><section class="hero"><div class="container hero-layout"><div class="hero-copy"><div class="eyebrow"><span class="eyebrow-symbol" aria-hidden="true">✳</span> ${esc(t('trust'))}</div><h1>${esc(t('heroLine1'))}<br/><span>${esc(t('heroLine2'))}</span></h1><p class="hero-desc">${esc(t('heroDesc'))}</p><div class="hero-search-wrap">${searchForm('hero')}</div><div class="hero-chips"><span>${I('shield', 15)} ${esc(t('chipPrices'))}</span><span>${I('compare', 15)} ${esc(t('chipExact'))}</span><span>${I('location', 15)} ${esc(t('chipLocal'))}</span></div><div class="hero-note">${I('info', 14)} ${esc(t('heroNote', { medicines: num(counts.medicines || 0), pharmacies: num(counts.pharmacies || 0) }))}</div></div>${heroVisual(data.hero)}</div></section>
<section class="trust-strip" aria-label="${esc(t('threeQuestions'))}"><div class="container trust-row"><span>${esc(t('threeQuestions'))}</span><div><span class="trust-number">01</span> ${esc(t('q1'))}</div><div><span class="trust-number">02</span> ${esc(t('q2'))}</div><div><span class="trust-number">03</span> ${esc(t('q3'))}</div></div></section>
<section class="section features"><div class="container"><div class="section-top"><div><span class="overline">${esc(t('whyDawacheck'))}</span><h2>${esc(t('sectionTitle'))}</h2><p>${esc(t('sectionText'))}</p></div><a class="text-link" href="#/about">${esc(t('learnMission'))} ${I('arrow-up-right', 16)}</a></div><div class="feature-grid">${[
      ['shield', 'feat1Title', 'feat1Text', 'mint', '#/search'],
      ['compare', 'feat2Title', 'feat2Text', 'peach', '#/search'],
      ['map-pin', 'feat3Title', 'feat3Text', 'blue', '#/map'],
      ['bell', 'feat4Title', 'feat4Text', 'lilac', '#/dashboard']
    ].map(([ic, title, desc, tone, href]) => `<a class="feature-card" href="${href}"><span class="feature-icon ${tone}">${I(ic, 22)}</span><h3>${esc(t(title))}</h3><p>${esc(t(desc))}</p><span class="feature-trace">${I('arrow-up-right', 18)}</span></a>`).join('')}</div></div></section>
<section class="section discovery"><div class="container"><div class="section-top"><div><span class="overline">${esc(t('getStarted'))}</span><h2>${esc(t('discoverTitle'))}</h2><p>${esc(t('discoverText'))}</p></div><a href="#/search" class="text-link">${esc(t('viewAll'))} ${I('arrow', 16)}</a></div><div class="popular-grid">${data.popular.map((m) => `<a href="#/medicine/${esc(m.slug)}" class="popular-card">${medal(m)}<div class="popular-info"><div class="small-eyebrow">${esc(categoryName(m.category))}</div><h3>${esc(m.brand)}</h3><p>${esc(m.ingredient)} · ${esc(m.strength)}</p><div class="popular-bottom"><strong>${money(m.mrp)}</strong><span class="round-arrow">${I('arrow-up-right', 17)}</span></div><small class="popular-eq">${esc(t('alternativesCount', { n: m.equivalents }))}</small></div></a>`).join('')}</div><p class="data-caption">${I('info', 14)} ${esc(state.meta?.sampleData ? t('sampleCaption') : t('priceCaption'))}</p></div></section>
<section class="section how"><div class="container how-layout"><div class="how-intro"><span class="overline">${esc(t('howItWorks'))}</span><h2>${esc(t('howTitle'))}</h2><p>${esc(t('howText'))}</p><a class="button button-dark" href="#/search">${esc(t('start'))} ${I('arrow', 17)}</a></div><div class="steps">${[['01', 'step1Title', 'step1Text'], ['02', 'step2Title', 'step2Text'], ['03', 'step3Title', 'step3Text']].map(([n, title, desc]) => `<div class="step"><span class="step-number">${n}</span><div><h3>${esc(t(title))}</h3><p>${esc(t(desc))}</p></div><span class="step-arrow">${I('arrow-up-right', 19)}</span></div>`).join('')}</div></div></section>
<section class="section safety-section"><div class="container"><div class="safety-panel"><div class="safety-icon">${I('shield-check', 29)}</div><div><span class="overline">${esc(t('healthFirst'))}</span><h2>${esc(t('safetyTitle'))}</h2><p>${esc(t('safetyText'))}</p></div><a href="#/guides" class="button button-light">${esc(t('readGuides'))} ${I('arrow', 17)}</a></div></div></section></main>`;
  }
};
