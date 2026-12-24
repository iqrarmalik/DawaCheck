// Application state, translation, event-handler registry, toasts and modals.
import { dict } from './i18n.js';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem('dawa-' + key)) ?? fallback; } catch { return fallback; } };
export const savePref = (key, value) => { try { localStorage.setItem('dawa-' + key, JSON.stringify(value)); } catch { /* storage disabled */ } };

export const state = {
  user: null,                     // signed-in user from /api/auth/me
  meta: null,                     // cities, sample-data flag, counts
  lang: read('lang', 'en') === 'ur' ? 'ur' : 'en',
  city: read('city', 'Islamabad'),
  route: { name: '', params: {}, query: new URLSearchParams() },
  page: { status: 'loading', data: null, error: null },
  mobile: false,
  modal: null,                    // { kind: 'auth' } | { kind: 'custom', html, onClose }
  auth: { step: 'signin', email: '', devCode: '', message: '', after: null }
};

/** Translate a key into the current language, with {placeholders}. */
export function t(key, vars) {
  let text = dict[state.lang]?.[key] ?? dict.en[key];
  if (text === undefined) { console.warn('[i18n] missing key', key); return key; }
  if (vars) text = text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return text;
}
export const tMaybe = (key) => dict[state.lang]?.[key] ?? dict.en[key];

// ---- Event handler registry: pages register handlers by name; app.js dispatches. ----
export const handlers = { action: {}, form: {}, change: {}, input: {} };
export const on = (type, name, fn) => { handlers[type][name] = fn; };

// ---- Controller hooks set by app.js (render, reload current page, navigate). ----
export const ctl = { render: () => {}, reload: () => {}, navigate: () => {} };

// ---- Toast notifications (aria-live region, does not re-render the page) ----
let toastTimer;
export function toast(message, kind = 'ok') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  clearTimeout(toastTimer);
  root.innerHTML = `<div class="toast ${kind === 'error' ? 'toast-error' : ''}" role="${kind === 'error' ? 'alert' : 'status'}">${message.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))}</div>`;
  toastTimer = setTimeout(() => { root.innerHTML = ''; }, 4200);
}

// ---- Modal dialog with focus management ----
let lastFocus = null;
export function openModal(modal) {
  if (!state.modal) lastFocus = document.activeElement;
  state.modal = modal;
  renderModal();
}
export function closeModal() {
  const closing = state.modal;
  state.modal = null;
  renderModal();
  closing?.onClose?.();
  // The /login page shows a short note while the sign-in dialog is open; show the form again.
  if (closing?.kind === 'auth' && state.route?.name === 'login') ctl.render();
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  lastFocus = null;
}
let modalRenderer = () => '';
export const setModalRenderer = (fn) => { modalRenderer = fn; };
export function renderModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = state.modal ? modalRenderer(state.modal) : '';
  document.body.classList.toggle('modal-open', Boolean(state.modal));
  if (state.modal) {
    const target = root.querySelector('[autofocus], input:not([type=hidden]), select, textarea, button:not(.modal-close)');
    (target || root.querySelector('.modal'))?.focus();
  }
}

// ---- Form helpers: show server-side validation messages next to fields ----
export function clearFormErrors(form) {
  form.querySelectorAll('.field-error').forEach((el) => { el.hidden = true; el.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  const summary = form.querySelector('.form-error');
  if (summary) { summary.hidden = true; summary.textContent = ''; }
}
export function showFormErrors(form, err) {
  clearFormErrors(form);
  const fields = err?.fields || {};
  let first = null;
  for (const [name, message] of Object.entries(fields)) {
    const input = form.querySelector(`[name="${CSS.escape(name)}"]`);
    const slot = form.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
    if (input) { input.setAttribute('aria-invalid', 'true'); first ||= input; }
    if (slot) { slot.textContent = message; slot.hidden = false; }
  }
  const summary = form.querySelector('.form-error');
  if (summary) { summary.textContent = err?.message || t('errorText'); summary.hidden = false; }
  else toast(err?.message || t('errorText'), 'error');
  (first || summary)?.focus?.();
}
/** Disables a form's submit button while an async task runs. */
export async function busy(form, task) {
  const button = form.querySelector('[type=submit]');
  if (button?.disabled) return undefined;
  if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  try { return await task(); } finally { if (button && document.contains(button)) { button.disabled = false; button.removeAttribute('aria-busy'); } }
}
