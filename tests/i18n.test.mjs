// FR-15: every interface string used by the front end exists in English and Urdu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dict } from '../public/js/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js') && !p.endsWith('i18n.js')) files.push(p); } })(root);
const source = files.map((f) => readFileSync(f, 'utf8')).join('\n');

test('I01 every t() key used in the front end is translated in both languages', () => {
  const used = new Set([...source.matchAll(/\bt(?:Maybe)?\(\s*'([A-Za-z0-9_]+)'\s*[,)]/g)].map((m) => m[1]));
  assert.ok(used.size > 400, `expected many keys, found ${used.size}`);
  const missing = [...used].filter((k) => !(k in dict.en) || !(k in dict.ur));
  assert.deepEqual(missing, []);
});

test('I02 English and Urdu dictionaries have the same keys and placeholders', () => {
  assert.deepEqual(Object.keys(dict.en).sort(), Object.keys(dict.ur).sort());
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  const mismatched = Object.keys(dict.en).filter((k) => vars(dict.en[k]) !== vars(dict.ur[k]));
  assert.deepEqual(mismatched, []);
  assert.ok(Object.values(dict.ur).every((v) => typeof v === 'string' && v.trim()));
});

test('I03 dynamic keys (roles, states, units, cities, categories, admin sections) are complete', () => {
  const need = [
    ...['user', 'pharmacist', 'admin'].map((r) => 'role_' + r),
    ...['pending', 'approved', 'rejected', 'visible', 'removed', 'live', 'expired'].map((s) => 'state_' + s),
    ...['create', 'priceChange', 'update', 'unchanged', 'errors'].map((s) => 'csv_' + s),
    ...['tablet', 'capsule', 'ml', 'vial', 'g', 'inhaler', 'sachet', 'unit'].map((u) => 'unit_' + u),
    ...['islamabad', 'lahore', 'karachi'].map((c) => 'city_' + c),
    ...['overview', 'prices', 'medicines', 'pharmacists', 'reports', 'pharmacies', 'guides', 'users', 'emails'].flatMap((s) => ['admin_' + s, 'adminIntro_' + s])
  ];
  assert.deepEqual(need.filter((k) => !dict.en[k] || !dict.ur[k]), []);
});
