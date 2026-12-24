// Search results (design: wireframe 02). Server-side search with filters, sorting,
// pagination, typo fallback ("Did you mean") and a one-question satisfaction survey.
import { api } from '../api.js';
import { t, on, ctl, toast } from '../state.js';
import { esc, I, medal, money, breadcrumb, sampleBadge, formName, categoryName, qs, options, pager, num } from '../ui.js';
import { searchForm } from '../layout.js';

const params = (query) => ({
  q: query.get('q') || '', by: query.get('by') || 'all', category: query.get('category') || '',
  form: query.get('form') || '', sort: query.get('sort') || 'relevance', page: Number(query.get('page')) || 1
});
const hrefWith = (p, changes) => {
  const n = { ...p, ...changes };
  return `#/search${qs({ q: n.q, by: n.by === 'all' ? '' : n.by, category: n.category, form: n.form, sort: n.sort === 'relevance' ? '' : n.sort, page: n.page > 1 ? n.page : '' })}`;
};

function feedbackBox(q) {
  if (!q || sessionStorage.getItem('dawa-feedback')) return '';
  return `<section class="feedback-box" aria-labelledby="feedback-title"><div><h2 id="feedback-title">${esc(t('feedbackTitle'))}</h2><p>${esc(t('feedbackText'))}</p></div><div class="rating-row" role="group" aria-label="${esc(t('feedbackTitle'))}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="rating-star" data-action="feedback" data-rating="${n}" data-query="${esc(q)}" aria-label="${esc(t('ratingLabel', { n }))}">${I('star', 22)}<span>${n}</span></button>`).join('')}</div></section>`;
}

on('action', 'feedback', async (el) => {
  await api('/feedback', { method: 'POST', body: { rating: Number(el.dataset.rating), query: el.dataset.query } });
  sessionStorage.setItem('dawa-feedback', '1');
  el.closest('.feedback-box').innerHTML = `<p class="feedback-thanks">${I('check', 18)} ${esc(t('feedbackThanks'))}</p>`;
});

on('change', 'search-filter', (el) => {
  const p = params(new URLSearchParams(location.hash.split('?')[1] || ''));
  ctl.navigate(hrefWith(p, { [el.name]: el.value, page: 1 }));
});

on('form', 'search', (form, fd) => {
  const q = String(fd.get('q') || '').trim();
  if (q.length === 1) { toast(t('searchTooShort'), 'error'); return; }
  const current = location.hash.startsWith('#/search') ? params(new URLSearchParams(location.hash.split('?')[1] || '')) : {};
  ctl.navigate(`#/search${qs({ q, by: fd.get('by') || (current.by !== 'all' ? current.by : ''), category: current.category, form: current.form, sort: current.sort !== 'relevance' ? current.sort : '' })}`);
});

export default {
  name: 'search',
  title: () => t('explore'),
  load: async ({ query }) => {
    const p = params(query);
    const [results, facets] = await Promise.all([
      api(`/medicines${qs({ q: p.q, by: p.by, category: p.category, form: p.form, sort: p.sort, page: p.page })}`),
      api('/medicines/facets')
    ]);
    return { p, results, facets };
  },
  view: ({ p, results, facets }) => {
    const { total } = results;
    return `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding">${breadcrumb([[t('explore')]])}<div class="page-heading compact"><div><span class="overline">${esc(t('medicineDirectory').toUpperCase())}</span><h1>${esc(t('searchTitle'))}</h1><p>${esc(t('searchIntro', { n: num(facets.total) }))}</p></div>${results.results.some((m) => m.isSample) ? sampleBadge() : ''}</div><div class="results-search">${searchForm('page', p.q, p.by)}</div>
<div class="results-filters" role="group" aria-label="${esc(t('filters'))}"><div class="filter-chip"><label for="f-by">${esc(t('searchIn'))}</label><select id="f-by" name="by" data-change="search-filter">${options([['all', t('byAll')], ['brand', t('byBrand')], ['ingredient', t('byIngredient')]], p.by)}</select></div><div class="filter-chip"><label for="f-category">${esc(t('category'))}</label><select id="f-category" name="category" data-change="search-filter">${options([['', t('allCategories')], ...facets.categories.map((c) => [c.name, `${categoryName(c.name)} (${c.count})`])], p.category)}</select></div><div class="filter-chip"><label for="f-form">${esc(t('dosageForm'))}</label><select id="f-form" name="form" data-change="search-filter">${options([['', t('allForms')], ...facets.forms.map((f) => [f.name, `${formName(f.name)} (${f.count})`])], p.form)}</select></div></div>
<div class="results-toolbar"><div aria-live="polite"><strong>${esc(t('resultsCount', { n: num(total) }))}</strong><span>${p.q ? ` ${esc(t('forQuery', { q: p.q }))}` : ''}</span></div><div class="sort-control">${I('sliders', 17)} <label for="sort">${esc(t('sortBy'))}</label><select id="sort" name="sort" data-change="search-filter">${options([['relevance', t('sortRelevance')], ['price', t('sortPrice')], ['name', t('sortName')]], p.sort)}</select></div></div>
${results.fuzzy ? `<div class="info-strip fuzzy-note" role="status">${I('spark', 18)} <span>${esc(t('noExactMatch', { q: p.q }))} <a href="${hrefWith(p, { q: results.didYouMean, page: 1 })}"><strong>${esc(t('didYouMean', { term: results.didYouMean }))}</strong></a></span></div>` : ''}
${results.results.length ? `<div class="results-grid">${results.results.map((m) => `<a class="result-card" href="#/medicine/${esc(m.slug)}"><div class="result-card-top">${medal(m)}<span class="result-tag">${esc(categoryName(m.category))}</span></div><div class="result-card-main"><h2>${esc(m.brand)} ${I('arrow-up-right', 17)}</h2><p>${esc(m.ingredient)} · ${esc(m.strength)}</p><div class="result-specs"><span>${I('capsule', 14)} ${esc(formName(m.form))}</span><span>${esc(t('packOf', { n: num(m.packSize) }))}</span>${m.nti ? `<span class="nti-spec">${I('alert', 13)} NTI</span>` : ''}</div></div><div class="result-card-bottom"><div><small>${esc(t('perUnitPrice', { unit: t('unit_' + m.unit) }))}: ${money(m.perUnit)}</small><strong>${money(m.mrp)}</strong></div><div class="equivalent-tag">${esc(m.equivalents ? t('alternativesCount', { n: m.equivalents }) : t('noAlternative'))}</div></div></a>`).join('')}</div>${pager(results.page, results.pages, (n) => hrefWith(p, { page: n }))}` : `<div class="empty-state">${I('search', 32)}<h2>${esc(t('noResultsTitle'))}</h2><p>${esc(t('noResultsText'))}</p><a href="#/search" class="button button-primary">${esc(t('viewAllMedicines'))} ${I('arrow', 16)}</a></div>`}
${feedbackBox(p.q)}<div class="info-strip">${I('info', 19)} ${esc(t('searchInfo'))}</div></div></main>`;
  }
};
