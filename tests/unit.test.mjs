// Unit tests for the server's pure helper modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers.mjs';
import { pngWithMetadata } from './helpers.mjs';
import { editDistance, matchScore, normalize } from '../server/lib/fuzzy.js';
import { parseCsv, csvToObjects, toCsv } from '../server/lib/csv.js';
import { detectImageType, stripImageMetadata } from '../server/lib/images.js';
import { validate, HttpError, passwordRule } from '../server/lib/validate.js';
import { hashPassword, checkPassword, newOtp } from '../server/lib/security.js';

test('U01 fuzzy: edit distance handles typos and transpositions (FR-01)', () => {
  assert.equal(editDistance('paracetmol', 'paracetamol'), 1);
  assert.equal(editDistance('ibuporfen', 'ibuprofen'), 1);
  assert.ok(editDistance('omeprazole', 'zzzz') > 3);
  assert.equal(normalize('  Co-Amoxiclav 625 '), 'co amoxiclav 625');
  assert.ok(matchScore('para', 'Paracetamol') >= 90);
  assert.equal(matchScore('', 'x'), 0);
});

test('U02 csv: parses quoted fields, embedded commas and newlines', () => {
  const rows = parseCsv('a,b\r\n"x, y","line1\nline2"\r\n"say ""hi""",2\n');
  assert.deepEqual(rows[1], ['x, y', 'line1\nline2']);
  assert.deepEqual(rows[2], ['say "hi"', '2']);
  const { headers, records } = csvToObjects('Brand,MRP\nReliva,180\n');
  assert.deepEqual(headers, ['brand', 'mrp']);
  assert.equal(records[0].brand, 'Reliva');
});

test('U03 csv: export neutralises spreadsheet formula injection', () => {
  const out = toCsv(['brand', 'mrp'], [{ brand: '=HYPERLINK("http://evil")', mrp: -5 }]);
  assert.match(out, /'=HYPERLINK/);
  assert.match(out, /,-5\r\n$/);
});

test('U04 images: receipt metadata (location, EXIF) is removed (NFR-10)', () => {
  const png = pngWithMetadata();
  assert.equal(detectImageType(png), 'png');
  assert.ok(png.includes(Buffer.from('GPSLocation')));
  const { data, ext } = stripImageMetadata(png);
  assert.equal(ext, 'png');
  assert.ok(!data.includes(Buffer.from('GPSLocation')));
  assert.ok(!data.includes(Buffer.from('secret-camera')));
  assert.ok(data.includes(Buffer.from('IDAT')));
  assert.throws(() => stripImageMetadata(Buffer.from('<svg onload=alert(1)>')));
});

test('U05 validation: rejects bad input with per-field messages', () => {
  const rules = { email: { type: 'email', required: true }, age: { type: 'int', min: 1, max: 9 }, password: passwordRule };
  assert.throws(() => validate({ email: 'nope', age: '50', password: 'short' }, rules), (err) => {
    assert.ok(err instanceof HttpError);
    assert.equal(err.status, 400);
    assert.deepEqual(Object.keys(err.fields).sort(), ['age', 'email', 'password']);
    return true;
  });
  const ok = validate({ email: ' A@Example.COM ', age: '3', password: 'Secret123' }, rules);
  assert.equal(ok.email, 'a@example.com');
  assert.equal(ok.age, 3);
});

test('U06 security: passwords are bcrypt-hashed and OTPs are 6 digits (NFR-07)', async () => {
  const hash = await hashPassword('Secret123');
  assert.match(hash, /^\$2[aby]\$/);
  assert.ok(await checkPassword('Secret123', hash));
  assert.ok(!(await checkPassword('secret123', hash)));
  for (let i = 0; i < 50; i++) assert.match(newOtp(), /^\d{6}$/);
});
