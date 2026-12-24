// DawaCheck front end: hash router, page loading and global event delegation.
// Pages live in js/pages/*.js and register their own handlers via on(...).
import { api } from './js/api.js';
import { state, t, handlers, ctl, savePref, toast, openModal, closeModal, renderModal, setModalRenderer } from './js/state.js';
import { header, footer } from './js/layout.js';
import { esc, I, loadingView, errorView, signInRequired } from './js/ui.js';
import { authModal } from './js/pages/auth.js';
import { initSuggest } from './js/suggest.js';
import home from './js/pages/home.js';
import search from './js/pages/search.js';
import medicine from './js/pages/medicine.js';
import map from './js/pages/map.js';
import { guidesPage, guidePage } from './js/pages/guides.js';
import stats from './js/pages/stats.js';
import about from './js/pages/about.js';
import { loginPage } from './js/pages/auth.js';
import dashboard from './js/pages/dashboard.js';
import { stockReportPage, overchargeReportPage } from './js/pages/reports.js';
import pharmacist from './js/pages/pharmacist.js';
import admin from './js/pages/admin.js';

const $app = document.getElementById('app');

// Route table. `auth: true` pages ask guests to sign in; `admin: true` pages need role=admin
// (the API enforces the same rules on the server for every request).
const routes = [
  ['', home], ['search', search], ['medicine/:slug', medicine], ['map', map], ['guides', guidesPage], ['guide/:slug', guidePage],
  ['statistics', stats], ['about', about], ['login', loginPage], ['dashboard', dashboard], ['report-stock', stockReportPage],
  ['report-overcharge', overchargeReportPage], ['pharmacist', pharmacist], ['admin', admin], ['admin/:section', admin]
];

function matchRoute() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  for (const [pattern, page] of routes) {
    const pp = pattern.split('/').filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params = {};
    if (pp.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(parts[i])), true) : seg === parts[i]))) {
      return { name: page.name, page, params, query: new URLSearchParams(query) };
    }
  }
  return { name: 'notfound', page: null, params: {}, query: new URLSearchParams(query) };
}

function mainHtml() {
  const { page } = state.route;
  if (!page) return errorView({ status: 404 });
  if (page.auth && !state.user) return signInRequired(t(page.authTitle || 'signInTitle'), t(page.authText || 'signInText'));
  if (page.admin && state.user?.role !== 'admin') return errorView({ status: 403, message: t('adminOnly') });
  if (state.page.status === 'loading') return loadingView();
  if (state.page.status === 'error') return errorView(state.page.error);
  return page.view(state.page.data, state.route);
}

function render() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';
  document.body.classList.toggle('urdu-mode', state.lang === 'ur');
  const active = document.activeElement?.id;
  $app.innerHTML = header() + mainHtml() + footer();
  const title = state.route.page?.title?.(state.page.data, state.route);
  document.title = title ? `${title} | DawaCheck` : `DawaCheck | ${t('docTitle')}`;
  if (state.page.status === 'ready') state.route.page?.mount?.(state.page.data, state.route);
  if (active && document.getElementById(active) && active !== 'main') document.getElementById(active).focus();
}

let loadToken = 0;
let navigated = false;
async function loadPage({ keepScroll = false } = {}) {
  state.route = matchRoute();
  state.mobile = false;
  const { page } = state.route;
  const token = ++loadToken;
  const blocked = page && ((page.auth && !state.user) || (page.admin && state.user?.role !== 'admin'));
  if (!page || blocked || !page.load) {
    state.page = { status: 'ready', data: null, error: null };
  } else {
    if (!keepScroll) { state.page = { status: 'loading', data: null, error: null }; render(); }
    try {
      const data = await page.load(state.route);
      if (token !== loadToken) return;
      state.page = { status: 'ready', data, error: null };
    } catch (error) {
      if (token !== loadToken) return;
      if (error.status === 401) { state.user = null; }
      state.page = { status: 'error', data: null, error };
    }
  }
  render();
  if (!keepScroll) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    // After in-app navigation, move focus to the new content (screen readers announce it).
    // On the very first load keep the natural order so Tab reaches the skip link first.
    if (navigated) document.getElementById('main')?.focus({ preventScroll: true });
    navigated = true;
  }
}

ctl.render = render;
ctl.reload = () => loadPage({ keepScroll: true });
ctl.navigate = (hash) => { if (location.hash === hash) loadPage(); else location.hash = hash; };

export async function refreshUser() {
  try { state.user = (await api('/auth/me')).user; } catch { state.user = null; }
}

// ---------- Global event delegation ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const name = el.dataset.action;
  if (name === 'close-overlay' && e.target !== el) return;
  if (el.tagName === 'BUTTON' || el.getAttribute('href') === '#') e.preventDefault();
  if (name === 'skip') { e.preventDefault(); const main = document.getElementById('main'); main?.focus(); main?.scrollIntoView(); return; }
  try {
    if (name === 'mobile') { state.mobile = !state.mobile; render(); return; }
    if (name === 'lang') {
      state.lang = state.lang === 'en' ? 'ur' : 'en';
      savePref('lang', state.lang);
      if (state.user) {
        state.user.lang = state.lang;
        api('/me', { method: 'PATCH', body: { name: state.user.name, phone: state.user.phone, city: state.user.city, lang: state.lang } }).catch(() => {});
      }
      render();
      renderModal();
      return;
    }
    if (name === 'close-modal' || name === 'close-overlay') { closeModal(); return; }
    if (name === 'auth') {
      state.auth = { step: el.dataset.step || 'signin', email: state.auth.email, devCode: '', message: '', after: el.dataset.after || null };
      openModal({ kind: 'auth' });
      return;
    }
    await handlers.action[name]?.(el, e);
  } catch (err) {
    if (err.status === 401) { openModal({ kind: 'auth' }); return; }
    toast(err.message || t('errorText'), 'error');
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const fn = handlers.form[form.dataset.form];
  if (!fn) return;
  try { await fn(form, new FormData(form), e); } catch (err) {
    if (err.status === 401) { state.auth.step = 'signin'; openModal({ kind: 'auth' }); return; }
    toast(err.message || t('errorText'), 'error');
  }
});

document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el) handlers.change[el.dataset.change]?.(el, e);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.modal) closeModal();
  if (e.key === 'Tab' && state.modal) {
    // Keep keyboard focus inside the open dialog.
    const focusable = [...document.querySelectorAll('#modal-root a[href], #modal-root button:not([disabled]), #modal-root input:not([type=hidden]), #modal-root select, #modal-root textarea')];
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

// Modal renderer: authentication dialog or a page-provided custom dialog.
setModalRenderer((modal) => {
  const inner = modal.kind === 'auth' ? authModal() : modal.html;
  return `<div class="modal-backdrop" data-action="close-overlay"><section class="modal ${modal.wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1"><button type="button" class="modal-close" aria-label="${esc(t('close'))}" data-action="close-modal">${I('x', 19)}</button>${inner}</section></div>`;
});

initSuggest();
window.addEventListener('hashchange', () => { if (state.modal?.kind !== 'auth') closeModal(); loadPage(); });

// Boot: load metadata and the current user, then render the first page.
(async () => {
  await Promise.all([
    api('/meta').then((meta) => { state.meta = meta; }).catch(() => { state.meta = { cities: ['Islamabad', 'Lahore', 'Karachi'], sampleData: false }; }),
    refreshUser()
  ]);
  if (state.user?.lang && state.user.lang !== state.lang) { state.lang = state.user.lang; savePref('lang', state.lang); }
  if (state.user?.city) state.city = state.user.city;
  loadPage();
})();
