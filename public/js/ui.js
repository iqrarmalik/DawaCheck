// Shared rendering helpers: escaping, icons, formatting and small reusable components.
import { t, tMaybe, state } from './state.js';

/** Escape text before inserting it into HTML (prevents XSS from any data value). */
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const iconPaths = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  'arrow-left': '<path d="M19 12H5m6 6-6-6 6-6"/>',
  'arrow-up-right': '<path d="M7 17 17 7M8 7h9v9"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  location: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  capsule: '<path d="M19 5a5 5 0 0 1 0 7l-7 7a5 5 0 0 1-7-7l7-7a5 5 0 0 1 7 0Z"/><path d="m8.5 8.5 7 7"/>',
  compare: '<path d="M8 4v16M16 4v16M4 8h8M12 16h8"/>',
  'map-pin': '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
  file: '<path d="M13 3H5v18h14V9z"/><path d="M13 3v6h6M8 13h8M8 17h8"/>',
  'file-text': '<path d="M13 3H5v18h14V9z"/><path d="M13 3v6h6M8 13h8M8 17h8"/>',
  'shield-check': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  sliders: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="white"/><circle cx="16" cy="17" r="2" fill="white"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6m0-10h.01"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M5 17v4h14v-4"/>',
  download: '<path d="M12 3v13m-5-5 5 5 5-5M5 17v4h14v-4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  filter: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
  spark: '<path d="m12 2 2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  alert: '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  locate: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  badge: '<path d="m12 2 2.4 2.1 3.2-.2.6 3.1 2.7 1.8-1.3 2.9 1.3 2.9-2.7 1.8-.6 3.1-3.2-.2L12 22l-2.4-2.1-3.2.2-.6-3.1-2.7-1.8 1.3-2.9-1.3-2.9 2.7-1.8.6-3.1 3.2.2Z"/><path d="m9 12 2 2 4-4"/>'
};

export const I = (name, size = 18) =>
  `<svg class="icon-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${iconPaths[name] || iconPaths.info}</svg>`;

const locale = () => (state.lang === 'ur' ? 'ur-PK' : 'en-PK');
export const num = (n, digits = 0) => Number(n).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: digits });
export const money = (n) => `${t('rs')} ${num(n, 2)}`;
export const pct = (n) => `${Math.round(n)}%`;
export const fmtDate = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function timeAgo(minutes) {
  if (minutes < 1) return t('justNow');
  if (minutes < 60) return t('minutesAgo', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return t('hoursAgo', { n: hours });
  return t('daysAgo', { n: Math.floor(hours / 24) });
}
export const minutesSince = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));

const FORM_KEYS = { Tablet: 'formTablet', Capsule: 'formCapsule', Syrup: 'formSyrup', Suspension: 'formSuspension', Drops: 'formDrops', Injection: 'formInjection', Cream: 'formCream', Ointment: 'formOintment', Gel: 'formGel', Inhaler: 'formInhaler', Sachet: 'formSachet' };
export const formName = (form) => (FORM_KEYS[form] ? t(FORM_KEYS[form]) : form);
export const unitName = (unit) => tMaybe('unit_' + unit) || unit;
export const categoryName = (c) => tMaybe('cat_' + String(c).toLowerCase().replace(/[^a-z]+/g, '_')) || c;
export const cityName = (c) => tMaybe('city_' + String(c).toLowerCase()) || c;

/** Illustrative medicine package artwork (kept from the approved design). */
export const medal = (m, size = 'regular') => `<div class="medicine-art tone-${esc(m.tone || 'mint')} ${size === 'large' ? 'medicine-art-large' : ''}" role="img" aria-label="${esc(t('artLabel', { name: m.brand }))}"><div class="medicine-art-top">dawa<span>check</span></div><span class="medicine-art-symbol">${I('plus', size === 'large' ? 38 : 22)}</span><div class="medicine-art-bottom"><strong>${esc(m.brand)}</strong><small>${esc(m.strength)} · ${esc(formName(m.form))}</small></div></div>`;

export const sampleBadge = () => `<span class="demo-pill"><span class="demo-dot"></span> ${esc(t('sampleData'))}</span>`;

export const breadcrumb = (items) => `<nav class="breadcrumb" aria-label="${esc(t('breadcrumb'))}"><a href="#/">${esc(t('home'))}</a>${items.map(([label, href]) => `${I('chevron', 13)}${href ? `<a href="${href}">${esc(label)}</a>` : `<span aria-current="page">${esc(label)}</span>`}`).join('')}</nav>`;

export const loadingView = () => `<main class="page-bg" id="main"><div class="container page-padding"><div class="loading-block" role="status"><span class="spinner"></span>${esc(t('loading'))}</div></div></main>`;

export const errorView = (err) => `<main class="page-bg" id="main"><div class="container"><div class="auth-required">${I('alert', 37)}<h1>${esc(err?.status === 404 ? t('notFoundTitle') : t('errorTitle'))}</h1><p>${esc(err?.status === 404 ? t('notFoundText') : err?.message || t('errorText'))}</p><a class="button button-primary" href="#/">${esc(t('backHome'))} ${I('arrow', 16)}</a></div></div></main>`;

export const signInRequired = (title, text) => `<main class="page-bg" id="main"><div class="container"><div class="auth-required">${I('user', 37)}<h1>${esc(title)}</h1><p>${esc(text)}</p><button class="button button-primary" type="button" data-action="auth" data-step="signin">${esc(t('signin'))} ${I('arrow', 17)}</button><button class="text-link under-button" type="button" data-action="auth" data-step="register">${esc(t('createAccount'))} ${I('arrow', 15)}</button></div></div></main>`;

export const pager = (page, pages, hrefFor) => pages <= 1 ? '' : `<nav class="pager" aria-label="${esc(t('pagination'))}">${page > 1 ? `<a class="button button-outline" href="${hrefFor(page - 1)}">${I('arrow-left', 15)} ${esc(t('previous'))}</a>` : '<span></span>'}<span>${esc(t('pageOf', { page, pages }))}</span>${page < pages ? `<a class="button button-outline" href="${hrefFor(page + 1)}">${esc(t('next'))} ${I('arrow', 15)}</a>` : '<span></span>'}</nav>`;

export const statusChip = (status, extraClass = '') => `<span class="status ${status === 'in' ? 'in' : 'out'} ${extraClass}">● ${esc(status === 'in' ? t('reportedIn') : t('reportedOut'))}</span>`;

/** Builds a query string, skipping empty values. */
export const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)).toString();
  return s ? `?${s}` : '';
};

export const options = (list, selected) => list.map(([value, label]) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`).join('');

export const fieldError = (name) => `<small class="field-error" data-error-for="${esc(name)}" hidden></small>`;
