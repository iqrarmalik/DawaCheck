// Sign in, registration with email OTP verification, and password reset (FR-08).
// The same panel is used inside the modal dialog and on the #/login page.
import { api } from '../api.js';
import { t, on, state, ctl, toast, closeModal, renderModal, showFormErrors, busy } from '../state.js';
import { esc, I, options, cityName, fieldError } from '../ui.js';

const inModal = () => state.modal?.kind === 'auth';
const rerender = () => (inModal() ? renderModal() : ctl.render());
const setStep = (step, extra = {}) => { Object.assign(state.auth, { step, message: '', devCode: '' }, extra); rerender(); };

on('action', 'auth-step', (el) => setStep(el.dataset.step));

function signedIn(user, message) {
  state.user = user;
  if (user.lang && user.lang !== state.lang) state.lang = user.lang;
  if (user.city) state.city = user.city;
  const after = state.auth.after;
  state.auth = { step: 'signin', email: '', devCode: '', message: '', after: null };
  if (inModal()) closeModal();
  toast(message || t('welcomeBack', { name: user.name.split(' ')[0] }));
  if (after && after !== location.hash) ctl.navigate(after);
  else if (location.hash.startsWith('#/login')) ctl.navigate(user.role === 'admin' ? '#/admin' : '#/dashboard');
  else ctl.reload();
}

on('form', 'signin', (form, fd) => busy(form, async () => {
  const email = String(fd.get('email') || '').trim();
  try {
    const { user } = await api('/auth/login', { method: 'POST', body: { email, password: fd.get('password') } });
    signedIn(user);
  } catch (err) {
    if (err.data?.needsVerification) { setStep('verify', { email: err.data.email || email, devCode: err.data.devCode || '', message: t('verifyFirst') }); return; }
    showFormErrors(form, err);
  }
}));

on('form', 'register', (form, fd) => busy(form, async () => {
  const body = Object.fromEntries(['name', 'email', 'phone', 'city', 'password'].map((k) => [k, String(fd.get(k) || '').trim()]));
  if (body.password !== String(fd.get('confirm') || '')) { showFormErrors(form, { message: t('passwordsDontMatch'), fields: { confirm: t('passwordsDontMatch') } }); return; }
  try {
    const res = await api('/auth/register', { method: 'POST', body: { ...body, lang: state.lang } });
    setStep('verify', { email: res.email, devCode: res.devCode || '', message: t('codeSent', { email: res.email }) });
  } catch (err) { showFormErrors(form, err); }
}));

on('form', 'verify', (form, fd) => busy(form, async () => {
  try {
    const { user } = await api('/auth/verify', { method: 'POST', body: { email: state.auth.email, code: String(fd.get('code') || '').trim() } });
    signedIn(user, t('verifiedWelcome'));
  } catch (err) { showFormErrors(form, err); }
}));

on('action', 'resend-code', async (el) => {
  const res = await api('/auth/resend', { method: 'POST', body: { email: state.auth.email, purpose: el.dataset.purpose } });
  state.auth.devCode = res.devCode || '';
  state.auth.message = t('newCodeSent');
  rerender();
});

on('form', 'forgot', (form, fd) => busy(form, async () => {
  const email = String(fd.get('email') || '').trim();
  try {
    const res = await api('/auth/forgot', { method: 'POST', body: { email } });
    setStep('reset', { email, devCode: res.devCode || '', message: t('resetSent') });
  } catch (err) { showFormErrors(form, err); }
}));

on('form', 'reset', (form, fd) => busy(form, async () => {
  if (fd.get('password') !== fd.get('confirm')) { showFormErrors(form, { message: t('passwordsDontMatch'), fields: { confirm: t('passwordsDontMatch') } }); return; }
  try {
    const { user } = await api('/auth/reset', { method: 'POST', body: { email: state.auth.email, code: String(fd.get('code') || '').trim(), password: fd.get('password') } });
    signedIn(user, t('passwordUpdated'));
  } catch (err) { showFormErrors(form, err); }
}));

const field = (name, label, input, help = '') => `<label class="form-label" for="auth-${name}">${esc(label)}</label>${input}${help ? `<small class="input-help">${esc(help)}</small>` : ''}${fieldError(name)}`;
const notice = () => `${state.auth.message ? `<p class="auth-message" role="status">${I('info', 15)} ${esc(state.auth.message)}</p>` : ''}${state.auth.devCode ? `<p class="dev-code" role="status">${I('mail', 15)} ${esc(t('devCodeNotice'))} <strong>${esc(state.auth.devCode)}</strong></p>` : ''}`;
const codeInput = `<input id="auth-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="\\d{6}" maxlength="6" required placeholder="123456" class="code-input"/>`;
const passwordInput = (name, auto) => `<input id="auth-${name}" name="${name}" type="password" required minlength="8" maxlength="72" autocomplete="${auto}"/>`;

export function authPanel() {
  const a = state.auth;
  const head = (icon, over, title, text) => `<div class="modal-badge">${I(icon, 23)}</div><span class="overline">${esc(over)}</span><h2 id="modal-title">${esc(title)}</h2><p>${esc(text)}</p>`;
  if (a.step === 'register') {
    return `${head('user', t('createAccount').toUpperCase(), t('registerTitle'), t('registerText'))}<form data-form="register" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p>${field('name', t('yourName'), '<input id="auth-name" name="name" required minlength="2" maxlength="70" autocomplete="name"/>')}${field('email', t('email'), `<input id="auth-email" name="email" type="email" required autocomplete="email" value="${esc(a.email)}"/>`)}${field('phone', t('phoneOptional'), '<input id="auth-phone" name="phone" type="tel" maxlength="20" autocomplete="tel" placeholder="0300 1234567"/>')}${field('city', t('city'), `<select id="auth-city" name="city">${options((state.meta?.cities || []).map((c) => [c, cityName(c)]), state.city)}</select>`)}${field('password', t('password'), passwordInput('password', 'new-password'), t('passwordHelp'))}${field('confirm', t('confirmPassword'), passwordInput('confirm', 'new-password'))}<button class="button button-primary button-block" type="submit">${esc(t('createAccount'))} ${I('arrow', 16)}</button></form><p class="auth-switch">${esc(t('haveAccount'))} <button type="button" class="link-button" data-action="auth-step" data-step="signin">${esc(t('signin'))}</button></p>`;
  }
  if (a.step === 'verify') {
    return `${head('mail', t('verifyEmail').toUpperCase(), t('verifyTitle'), t('verifyText', { email: a.email }))}${notice()}<form data-form="verify" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p>${field('code', t('sixDigitCode'), codeInput)}<button class="button button-primary button-block" type="submit">${esc(t('verifyAndContinue'))} ${I('arrow', 16)}</button></form><p class="auth-switch"><button type="button" class="link-button" data-action="resend-code" data-purpose="verify">${esc(t('resendCode'))}</button> · <button type="button" class="link-button" data-action="auth-step" data-step="signin">${esc(t('backToSignin'))}</button></p>`;
  }
  if (a.step === 'forgot') {
    return `${head('lock', t('forgotPassword').toUpperCase(), t('forgotTitle'), t('forgotText'))}<form data-form="forgot" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p>${field('email', t('email'), `<input id="auth-email" name="email" type="email" required autocomplete="email" value="${esc(a.email)}"/>`)}<button class="button button-primary button-block" type="submit">${esc(t('sendResetCode'))} ${I('arrow', 16)}</button></form><p class="auth-switch"><button type="button" class="link-button" data-action="auth-step" data-step="signin">${esc(t('backToSignin'))}</button></p>`;
  }
  if (a.step === 'reset') {
    return `${head('lock', t('resetPassword').toUpperCase(), t('resetTitle'), t('resetText', { email: a.email }))}${notice()}<form data-form="reset" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p>${field('code', t('sixDigitCode'), codeInput)}${field('password', t('newPassword'), passwordInput('password', 'new-password'), t('passwordHelp'))}${field('confirm', t('confirmPassword'), passwordInput('confirm', 'new-password'))}<button class="button button-primary button-block" type="submit">${esc(t('updatePassword'))} ${I('arrow', 16)}</button></form><p class="auth-switch"><button type="button" class="link-button" data-action="resend-code" data-purpose="reset">${esc(t('resendCode'))}</button> · <button type="button" class="link-button" data-action="auth-step" data-step="signin">${esc(t('backToSignin'))}</button></p>`;
  }
  return `${head('lock', t('welcomeOver'), t('signinTitle'), t('signinText'))}${notice()}<form data-form="signin" novalidate><p class="form-error" role="alert" tabindex="-1" hidden></p>${field('email', t('emailOrPhone'), `<input id="auth-email" name="email" type="text" inputmode="email" required autocomplete="username" spellcheck="false" value="${esc(a.email)}"/>`)}${field('password', t('password'), '<input id="auth-password" name="password" type="password" required maxlength="72" autocomplete="current-password"/>')}<button class="button button-primary button-block" type="submit">${esc(t('signin'))} ${I('arrow', 16)}</button></form><p class="auth-switch"><button type="button" class="link-button" data-action="auth-step" data-step="forgot">${esc(t('forgotPassword'))}</button></p><p class="auth-switch">${esc(t('noAccount'))} <button type="button" class="link-button" data-action="auth-step" data-step="register">${esc(t('createAccount'))}</button></p><span class="form-footnote">${I('shield', 12)} ${esc(t('authFootnote'))}</span>`;
}

export const authModal = () => authPanel();

export const loginPage = {
  name: 'login',
  title: () => t('signin'),
  load: async ({ query }) => {
    const step = query.get('step');
    if (step && ['signin', 'register', 'forgot'].includes(step) && state.auth.step !== step && !state.auth.email) state.auth.step = step;
    return {};
  },
  view: () => state.user
    ? `<main class="page-bg" id="main" tabindex="-1"><div class="container"><div class="auth-required">${I('check', 37)}<h1>${esc(t('alreadySignedIn'))}</h1><a class="button button-primary" href="#/dashboard">${esc(t('dashboard'))} ${I('arrow', 16)}</a></div></div></main>`
    : `<main class="page-bg" id="main" tabindex="-1"><div class="container page-padding"><div class="auth-page"><section class="modal auth-inline" aria-labelledby="modal-title">${state.modal?.kind === 'auth' ? `<p>${esc(t('signinInDialog'))}</p>` : authPanel()}</section></div></div></main>`
};
