// Small, explicit server-side validation helpers. Every route validates its input
// here before touching the database, and returns 400 with per-field messages.

export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const CITIES = ['Islamabad', 'Lahore', 'Karachi'];
export const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Drops', 'Injection', 'Cream', 'Ointment', 'Inhaler', 'Sachet', 'Gel'];

// Removes control characters and trims. Output is still HTML-escaped on render.
export const clean = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

/**
 * Validate `input` against `rules`. Each rule: { type, required, min, max, pattern, oneOf, label }.
 * Returns the cleaned values or throws HttpError(400) listing every invalid field.
 */
export function validate(input, rules) {
  const out = {};
  const fields = {};
  for (const [key, rule] of Object.entries(rules)) {
    const label = rule.label || key;
    let value = input?.[key];
    if (typeof value === 'string' || value === undefined || value === null) value = clean(value);
    const empty = value === '' || value === undefined || value === null;
    if (empty) {
      if (rule.required) fields[key] = `${label} is required.`;
      else out[key] = rule.default ?? (rule.type === 'number' || rule.type === 'int' ? null : '');
      continue;
    }
    switch (rule.type) {
      case 'email':
        value = String(value).toLowerCase();
        if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) fields[key] = `Enter a valid email address.`;
        break;
      case 'int':
      case 'number': {
        const num = Number(value);
        if (!Number.isFinite(num) || (rule.type === 'int' && !Number.isInteger(num))) { fields[key] = `${label} must be a number.`; break; }
        if (rule.min !== undefined && num < rule.min) fields[key] = `${label} must be at least ${rule.min}.`;
        else if (rule.max !== undefined && num > rule.max) fields[key] = `${label} must be at most ${rule.max}.`;
        value = num;
        break;
      }
      case 'bool':
        value = value === true || value === 'true' || value === '1' || value === 1 || value === 'on';
        break;
      case 'date': {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value + 'T00:00:00Z'))) { fields[key] = `${label} must be a valid date.`; break; }
        const today = new Date().toISOString().slice(0, 10);
        if (rule.notFuture && value > today) fields[key] = `${label} cannot be in the future.`;
        if (rule.maxAgeDays) {
          const oldest = new Date(Date.now() - rule.maxAgeDays * 86400000).toISOString().slice(0, 10);
          if (value < oldest) fields[key] = `${label} must be within the last ${rule.maxAgeDays} days.`;
        }
        break;
      }
      default: // string
        value = String(value);
        if (rule.min && value.length < rule.min) fields[key] = `${label} must be at least ${rule.min} characters.`;
        else if (rule.max && value.length > rule.max) fields[key] = `${label} must be at most ${rule.max} characters.`;
        else if (rule.pattern && !rule.pattern.test(value)) fields[key] = rule.patternMessage || `${label} has an invalid format.`;
    }
    if (!fields[key] && rule.oneOf && !rule.oneOf.includes(value)) fields[key] = `${label} must be one of: ${rule.oneOf.join(', ')}.`;
    if (!fields[key]) out[key] = value;
  }
  if (Object.keys(fields).length) throw new HttpError(400, 'Please correct the highlighted fields.', fields);
  return out;
}

export const passwordRule = {
  type: 'string', required: true, min: 8, max: 72, label: 'Password',
  pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/, patternMessage: 'Password must contain at least one letter and one number.'
};

export const phoneRule = {
  type: 'string', max: 20, label: 'Phone',
  pattern: /^\+?[0-9][0-9\s-]{8,18}$/, patternMessage: 'Enter a valid phone number, e.g. 0300 1234567.'
};

/** Normalises Pakistani mobile numbers to 03XXXXXXXXX so "+92 300 1234567" and "0300-1234567" match. */
export function normalizePhone(value) {
  const digits = String(value || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('92') && digits.length === 12) return '0' + digits.slice(2);
  if (digits.startsWith('3') && digits.length === 10) return '0' + digits;
  return digits;
}

export const idParam = (value, label = 'id') => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, `Invalid ${label}.`);
  return id;
};
