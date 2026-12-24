// Autocomplete for medicine search boxes (FR-01). Calls /api/medicines/suggest, which
// tolerates spelling mistakes. Two modes:
//   data-input="suggest" -> choosing an option opens the medicine page
//   data-input="pick"    -> choosing an option fills a hidden "medicine" field in a form
import { api } from './api.js';
import { t, ctl } from './state.js';
import { esc, money, formName } from './ui.js';

let timer;
let controller;

function listFor(input) { return document.getElementById(input.getAttribute('aria-controls')); }

function close(input) {
  const list = listFor(input);
  if (list) { list.hidden = true; list.innerHTML = ''; }
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

function choose(input, option) {
  const mode = input.dataset.input;
  if (option.dataset.kind === 'ingredient') {
    close(input);
    if (mode === 'suggest') ctl.navigate(`#/search?q=${encodeURIComponent(option.dataset.value)}&by=ingredient`);
    else { input.value = option.dataset.value; input.dispatchEvent(new Event('input', { bubbles: true })); }
    return;
  }
  if (mode === 'suggest') { close(input); ctl.navigate(`#/medicine/${option.dataset.value}`); return; }
  const picker = input.closest('.picker');
  const hidden = picker.querySelector('input[type=hidden][name=medicine]');
  hidden.value = option.dataset.value;
  input.value = option.dataset.label;
  input.dataset.chosen = input.value;
  picker.dataset.mrp = option.dataset.mrp;
  close(input);
  picker.dispatchEvent(new CustomEvent('medicine-picked', { bubbles: true, detail: { slug: option.dataset.value, mrp: Number(option.dataset.mrp), label: option.dataset.label } }));
}

async function update(input) {
  const term = input.value.trim();
  if (input.dataset.input === 'pick') {
    const picker = input.closest('.picker');
    const hidden = picker?.querySelector('input[type=hidden][name=medicine]');
    if (hidden && input.value !== input.dataset.chosen) { hidden.value = ''; picker.dispatchEvent(new CustomEvent('medicine-picked', { bubbles: true, detail: null })); }
  }
  if (term.length < 2) { close(input); return; }
  controller?.abort();
  controller = new AbortController();
  let data;
  try { data = await api(`/medicines/suggest?q=${encodeURIComponent(term)}`, { signal: controller.signal }); } catch { return; }
  if (document.activeElement !== input) return;
  const list = listFor(input);
  if (!list) return;
  const id = list.id;
  const ingredientOptions = data.ingredients.map((ing, i) => `<li role="option" id="${id}-i${i}" class="suggest-option suggest-ingredient" data-kind="ingredient" data-value="${esc(ing)}" aria-selected="false"><span>${esc(t('allWithIngredient', { ingredient: ing }))}</span></li>`);
  const medOptions = data.medicines.map((m, i) => `<li role="option" id="${id}-m${i}" class="suggest-option" data-kind="medicine" data-value="${esc(m.slug)}" data-label="${esc(`${m.brand} (${m.strength} ${formName(m.form)})`)}" data-mrp="${m.mrp}" aria-selected="false"><span><strong>${esc(m.brand)}</strong><small>${esc(m.ingredient)} · ${esc(m.strength)} · ${esc(formName(m.form))}</small></span><em>${esc(money(m.mrp))}</em></li>`);
  const all = input.dataset.input === 'suggest' ? [...ingredientOptions, ...medOptions] : medOptions;
  list.innerHTML = all.length ? all.join('') : `<li class="suggest-empty" role="presentation">${esc(t('noSuggestions'))}</li>`;
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}

function move(input, delta) {
  const list = listFor(input);
  if (!list || list.hidden) return;
  const opts = [...list.querySelectorAll('[role=option]')];
  if (!opts.length) return;
  let i = opts.findIndex((o) => o.getAttribute('aria-selected') === 'true');
  i = (i + delta + opts.length) % opts.length;
  opts.forEach((o, j) => o.setAttribute('aria-selected', String(i === j)));
  input.setAttribute('aria-activedescendant', opts[i].id);
  opts[i].scrollIntoView({ block: 'nearest' });
}

export function initSuggest() {
  document.addEventListener('input', (e) => {
    const input = e.target.closest('[data-input="suggest"], [data-input="pick"]');
    if (!input) return;
    clearTimeout(timer);
    timer = setTimeout(() => update(input), 160);
  });
  document.addEventListener('keydown', (e) => {
    const input = e.target.closest('[data-input="suggest"], [data-input="pick"]');
    if (!input) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move(input, 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(input, -1); }
    else if (e.key === 'Escape') close(input);
    else if (e.key === 'Enter') {
      const active = document.getElementById(input.getAttribute('aria-activedescendant') || '');
      if (active) { e.preventDefault(); choose(input, active); }
      else if (input.dataset.input === 'pick') e.preventDefault();
    }
  });
  // mousedown (not click) so the choice registers before the input loses focus
  document.addEventListener('mousedown', (e) => {
    const option = e.target.closest('.suggest-option');
    if (!option) return;
    e.preventDefault();
    const input = document.querySelector(`[aria-controls="${option.parentElement.id}"]`);
    if (input) choose(input, option);
  });
  document.addEventListener('focusout', (e) => {
    const input = e.target.closest?.('[data-input="suggest"], [data-input="pick"]');
    if (input) setTimeout(() => close(input), 120);
  });
}

/** Medicine picker markup for report forms. */
export function medicinePicker({ id, slug = '', label = '', required = true }) {
  return `<div class="picker"><input type="hidden" name="medicine" value="${esc(slug)}"/><input id="${id}" type="text" data-input="pick" data-chosen="${esc(label)}" value="${esc(label)}" placeholder="${esc(t('pickMedicinePlaceholder'))}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" ${required ? 'aria-required="true"' : ''}/><ul class="suggest-list" id="${id}-list" role="listbox" hidden></ul></div>`;
}
