// Collections, schema validation rules and indexes. Applied automatically when the server
// connects, so a fresh MongoDB database needs no manual setup.
//
// MongoDB is schemaless by default; the $jsonSchema validators below make the database itself
// reject malformed documents (the server validates every request first as well).

const str = { bsonType: 'string' };
const num = { bsonType: ['double', 'int', 'long', 'decimal'] };
const int = { bsonType: ['int', 'long'] };
const bool = { bsonType: 'bool' };
const nullable = (t) => ({ bsonType: [...[].concat(t.bsonType), 'null'] });

const VALIDATORS = {
  users: {
    required: ['id', 'name', 'email', 'city', 'password_hash', 'role', 'email_verified', 'suspended', 'lang', 'created_at'],
    properties: {
      id: int, name: str, email: str, phone: nullable(str), city: str, password_hash: str,
      role: { enum: ['user', 'pharmacist', 'admin'] }, pharmacy_id: nullable(int),
      email_verified: bool, suspended: bool, lang: { enum: ['en', 'ur'] }, is_sample: bool, created_at: str
    }
  },
  medicines: {
    required: ['id', 'slug', 'brand', 'ingredient', 'strength', 'form', 'pack_size', 'unit', 'mrp', 'manufacturer', 'category', 'nti', 'price_source', 'price_updated', 'match_key', 'name_key'],
    properties: {
      id: int, slug: str, brand: str, ingredient: str, strength: str, form: str,
      pack_size: { ...num, minimum: 0, exclusiveMinimum: true }, unit: str,
      mrp: { ...num, minimum: 0, exclusiveMinimum: true }, manufacturer: str, category: str, nti: bool,
      price_source: str, price_updated: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      tone: str, is_sample: bool, match_key: str, name_key: str
    }
  },
  pharmacies: {
    required: ['id', 'name', 'city', 'area', 'lat', 'lng', 'verified'],
    properties: { id: int, name: str, city: str, area: str, address: str, lat: num, lng: num, verified: bool, is_sample: bool }
  },
  stock_reports: {
    required: ['id', 'medicine_id', 'pharmacy_id', 'user_id', 'status', 'moderation', 'created_at'],
    properties: {
      id: int, medicine_id: int, pharmacy_id: int, user_id: int, status: { enum: ['in', 'out'] },
      note: str, by_pharmacist: bool, moderation: { enum: ['visible', 'removed'] }, is_sample: bool, created_at: str
    }
  },
  overcharge_reports: {
    required: ['id', 'medicine_id', 'pharmacy_id', 'user_id', 'price_paid', 'mrp_at_time', 'purchase_date', 'status', 'created_at'],
    properties: {
      id: int, medicine_id: int, pharmacy_id: int, user_id: int,
      price_paid: { ...num, minimum: 0, exclusiveMinimum: true }, mrp_at_time: num,
      purchase_date: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, receipt_file: nullable(str),
      status: { enum: ['pending', 'approved', 'rejected'] }, is_sample: bool, created_at: str
    }
  },
  pharmacist_applications: {
    required: ['id', 'user_id', 'pharmacy_id', 'license_number', 'status'],
    properties: { id: int, user_id: int, pharmacy_id: int, license_number: str, status: { enum: ['pending', 'approved', 'rejected'] } }
  },
  guides: {
    required: ['id', 'slug', 'category', 'title_en', 'title_ur', 'excerpt_en', 'excerpt_ur', 'body_en', 'body_ur', 'published'],
    properties: { id: int, slug: str, read_minutes: int, published: bool }
  },
  feedback: {
    required: ['id', 'rating'],
    properties: { id: int, rating: { bsonType: ['int', 'long'], minimum: 1, maximum: 5 } }
  },
  email_outbox: {
    required: ['id', 'to_email', 'subject', 'body', 'kind', 'status'],
    properties: { id: int, status: { enum: ['sent', 'logged', 'failed'] } }
  }
};

const INDEXES = {
  users: [[{ id: 1 }, { unique: true }], [{ email: 1 }, { unique: true }], [{ phone: 1 }], [{ role: 1 }], [{ pharmacy_id: 1 }]],
  // Expired sessions are removed automatically by MongoDB's TTL monitor.
  sessions: [[{ token_hash: 1 }, { unique: true }], [{ user_id: 1 }], [{ expires_at: 1 }, { expireAfterSeconds: 0 }]],
  otp_codes: [[{ id: 1 }, { unique: true }], [{ user_id: 1, purpose: 1, id: -1 }]],
  medicines: [
    [{ id: 1 }, { unique: true }], [{ slug: 1 }, { unique: true }], [{ name_key: 1 }, { unique: true }],
    [{ match_key: 1 }], [{ brand: 1 }], [{ ingredient: 1 }], [{ category: 1 }], [{ form: 1 }], [{ price_updated: 1 }]
  ],
  price_history: [[{ id: 1 }, { unique: true }], [{ medicine_id: 1, changed_at: -1 }]],
  pharmacies: [[{ id: 1 }, { unique: true }], [{ city: 1, name: 1 }]],
  pharmacist_applications: [[{ id: 1 }, { unique: true }], [{ user_id: 1, status: 1 }], [{ status: 1, created_at: -1 }]],
  stock_reports: [
    [{ id: 1 }, { unique: true }], [{ medicine_id: 1, moderation: 1, created_at: -1 }], [{ pharmacy_id: 1 }],
    [{ user_id: 1, created_at: -1 }], [{ moderation: 1, created_at: -1 }]
  ],
  report_confirmations: [[{ report_id: 1, user_id: 1 }, { unique: true }]],
  overcharge_reports: [[{ id: 1 }, { unique: true }], [{ user_id: 1, created_at: -1 }], [{ status: 1, created_at: -1 }], [{ medicine_id: 1 }], [{ pharmacy_id: 1 }]],
  saved_medicines: [[{ user_id: 1, medicine_id: 1 }, { unique: true }], [{ medicine_id: 1 }]],
  restock_alerts: [[{ id: 1 }, { unique: true }], [{ user_id: 1, medicine_id: 1, city: 1 }, { unique: true }], [{ medicine_id: 1, city: 1 }]],
  guides: [[{ id: 1 }, { unique: true }], [{ slug: 1 }, { unique: true }]],
  search_logs: [[{ created_at: -1 }]],
  feedback: [[{ id: 1 }, { unique: true }]],
  email_outbox: [[{ id: 1 }, { unique: true }], [{ to_email: 1, kind: 1 }]],
  csv_imports: [[{ id: 1 }, { unique: true }]]
};

export async function ensureIndexes(db) {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [name, rules] of Object.entries(VALIDATORS)) {
    const validator = { $jsonSchema: { bsonType: 'object', ...rules } };
    try {
      if (existing.has(name)) await db.command({ collMod: name, validator, validationLevel: 'moderate', validationAction: 'error' });
      else await db.createCollection(name, { validator, validationLevel: 'moderate', validationAction: 'error' });
    } catch (err) {
      // Some hosted plans do not allow collMod for app users; indexes and server-side validation still apply.
      if (err.codeName !== 'NamespaceExists') console.warn(`[db] could not set validation rules on "${name}": ${err.message}`);
    }
  }
  for (const [name, list] of Object.entries(INDEXES)) {
    await db.collection(name).createIndexes(list.map(([key, options = {}]) => ({ key, ...options })));
  }
}
