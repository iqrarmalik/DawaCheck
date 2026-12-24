// Bilingual guide articles managed by admins (FR-17).
import { api } from '../api.js';
import { t, state } from '../state.js';
import { esc, I, breadcrumb, fmtDate } from '../ui.js';

const L = (obj) => obj[state.lang] || obj.en;

export const guidesPage = {
  name: 'guides',
  title: () => t('guides'),
  load: () => api('/guides'),
  view: ({ guides }) => `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding">${breadcrumb([[t('guides')]])}<div class="page-heading"><div><span class="overline">${esc(t('knowledgeCorner'))}</span><h1>${esc(t('guidesTitle'))}</h1><p>${esc(t('guidesIntro'))}</p></div></div>${guides.length ? `<div class="guide-grid">${guides.map((g) => `<a class="guide-card" href="#/guide/${esc(g.slug)}"><div class="guide-art tone-${esc(g.tone)}">${I(g.icon, 48)}<span class="guide-art-pattern" aria-hidden="true">✳</span></div><div class="guide-card-copy"><span class="overline">${esc(g.category)} · ${esc(t('minRead', { n: g.readMinutes }))}</span><h2 class="guide-card-title">${esc(L(g.title))}</h2><p>${esc(L(g.excerpt))}</p><span class="read-article">${esc(t('readGuide'))} ${I('arrow', 17)}</span></div></a>`).join('')}</div>` : `<div class="empty-state">${I('file-text', 32)}<h2>${esc(t('noGuides'))}</h2></div>`}<div class="info-strip">${I('info', 18)} ${esc(t('guidesInfo'))}</div></div></main>`
};

export const guidePage = {
  name: 'guide',
  title: (d) => d && L(d.guide.title),
  load: ({ params }) => api(`/guides/${encodeURIComponent(params.slug)}`),
  view: ({ guide: g }) => `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding guide-reading">${breadcrumb([[t('guides'), '#/guides'], [L(g.title)]])}<article class="guide-article"><span class="overline">${esc(g.category)} · ${esc(t('minRead', { n: g.readMinutes }))}</span><h1>${esc(L(g.title))}</h1><p class="article-lead">${esc(L(g.excerpt))}</p><div class="article-banner tone-${esc(g.tone)}">${I(g.icon, 64)}</div>${L(g.body).map((p) => `<p>${esc(p)}</p>`).join('')}<p class="article-updated">${esc(t('lastUpdated', { date: fmtDate(g.updatedAt) }))}</p><div class="clinical-warning" role="note">${I('shield-check', 22)}<p><strong>${esc(t('safetyReminder'))}</strong> ${esc(t('safetyReminderText'))}</p></div><a href="#/guides" class="button button-outline">${I('arrow-left', 16)} ${esc(t('browseGuides'))}</a></article></div></main>`
};
