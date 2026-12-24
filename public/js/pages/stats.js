// Public, anonymised city statistics (FR-16): approved overcharge reports and shortages.
// Only aggregates are shown; no report, receipt or user identity is ever published.
import { api } from '../api.js';
import { t, state } from '../state.js';
import { esc, I, breadcrumb, cityName, num, money } from '../ui.js';

// Categorical palette validated with the dataviz validator (light surface): fixed order by city.
const CITY_COLORS = { Islamabad: '#00897b', Lahore: '#c8702c', Karachi: '#5b6fb0' };
const monthLabel = (ym) => new Date(ym + '-01T00:00:00').toLocaleDateString(state.lang === 'ur' ? 'ur-PK' : 'en-PK', { month: 'short', year: '2-digit' });

function monthlyChart(monthly, cities) {
  const max = Math.max(1, ...monthly.flatMap((m) => cities.map((c) => m.counts[c])));
  const ticks = [0, Math.ceil(max / 2), max];
  return `<figure class="bar-chart" aria-labelledby="chart-title"><div class="chart-legend" aria-hidden="true">${cities.map((c) => `<span><i style="background:${CITY_COLORS[c]}"></i>${esc(cityName(c))}</span>`).join('')}</div><div class="chart-plot"><div class="chart-axis">${ticks.slice().reverse().map((v) => `<span>${v}</span>`).join('')}</div><div class="chart-groups">${monthly.map((m) => `<div class="chart-group"><div class="chart-bars">${cities.map((c) => `<span class="chart-bar" tabindex="0" style="height:${(m.counts[c] / max) * 100}%;background:${CITY_COLORS[c]}" aria-label="${esc(`${cityName(c)}, ${monthLabel(m.month)}: ${m.counts[c]}`)}"><span class="chart-tip" role="tooltip"><strong>${esc(cityName(c))}</strong> ${esc(monthLabel(m.month))}<br/>${esc(t('reportsN', { n: m.counts[c] }))}</span></span>`).join('')}</div><span class="chart-label">${esc(monthLabel(m.month))}</span></div>`).join('')}</div></div>
<details class="chart-table"><summary>${esc(t('showTable'))}</summary><div class="compare-table-wrap"><table class="compare-table"><caption class="sr-only">${esc(t('monthlyTitle'))}</caption><thead><tr><th scope="col">${esc(t('month'))}</th>${cities.map((c) => `<th scope="col">${esc(cityName(c))}</th>`).join('')}</tr></thead><tbody>${monthly.map((m) => `<tr><th scope="row">${esc(monthLabel(m.month))}</th>${cities.map((c) => `<td>${m.counts[c]}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details></figure>`;
}

export default {
  name: 'statistics',
  title: () => t('cityInsights'),
  load: () => api('/stats'),
  view: (d) => {
    const cities = d.cities.map((c) => c.city);
    const totalReports = d.cities.reduce((s, c) => s + c.overcharge.reports, 0);
    return `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding">${breadcrumb([[t('cityInsights')]])}<div class="page-heading"><div><span class="overline">${esc(t('transparencyInAction'))}</span><h1>${esc(t('statsTitle'))}</h1><p>${esc(t('statsIntro'))}</p></div></div>
<div class="stats-grid">${d.cities.map((c) => `<div class="stat-card city-card"><span class="city-name"><i style="background:${CITY_COLORS[c.city]}"></i>${esc(cityName(c.city))}</span><strong>${num(c.overcharge.reports)}</strong><span>${esc(t('approvedOvercharge'))}</span><small>${esc(t('avgAbove', { pct: c.overcharge.avgPercent }))}</small></div>`).join('')}<div class="stat-card"><strong>${num(totalReports)}</strong><span>${esc(t('totalApproved'))}</span><small>${esc(t('extraPaid', { amount: money(d.cities.reduce((s, c) => s + c.overcharge.totalExtra, 0)) }))}</small></div></div>
<section class="surface-card" aria-labelledby="chart-title"><span class="overline">${esc(t('lastSixMonths'))}</span><h2 id="chart-title">${esc(t('monthlyTitle'))}</h2><p>${esc(t('monthlyText'))}</p>${monthlyChart(d.monthly, cities)}</section>
<div class="shortage-grid">${d.cities.map((c) => `<section class="surface-card" aria-labelledby="short-${esc(c.city)}"><span class="overline">${esc(t('shortagesOver'))}</span><h2 id="short-${esc(c.city)}">${esc(cityName(c.city))}</h2><p class="stock-split">${I('check', 15)} ${esc(t('inReportsN', { n: c.stock.inStock }))} · ${I('x', 15)} ${esc(t('outReportsN', { n: c.stock.outOfStock }))}</p>${c.shortages.length ? `<ol class="shortage-list">${c.shortages.map((s) => `<li><a href="#/medicine/${esc(s.slug)}">${esc(s.brand)} <small>${esc(s.strength)}</small></a><span>${esc(t('reportsN', { n: s.reports }))}</span></li>`).join('')}</ol>` : `<p class="small-empty">${esc(t('noShortages'))}</p>`}</section>`).join('')}</div>
${d.topSearches.length ? `<section class="surface-card top-searches"><span class="overline">${esc(t('mostSearched'))}</span><h2>${esc(t('mostSearchedTitle'))}</h2><div class="tag-row">${d.topSearches.map((s) => `<a href="#/search?q=${encodeURIComponent(s.query)}" class="search-tag">${esc(s.query)} <small>${num(s.n)}</small></a>`).join('')}</div></section>` : ''}
<div class="surface-card insights-explainer"><span class="overline">${esc(t('howWeCount'))}</span><h2>${esc(t('howWeCountTitle'))}</h2><p>${esc(t('howWeCountText'))}</p><div class="insight-row"><span>${I('shield-check', 20)} ${esc(t('anonymisedOnly'))}</span><span>${I('clock', 20)} ${esc(t('moderatedData'))}</span><span>${I('map-pin', 20)} ${esc(t('citySummaries'))}</span></div></div></div></main>`;
  }
};
