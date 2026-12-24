// MongoDB connection and data-access helpers (official MongoDB Node.js driver).
//
// Every document keeps a numeric `id` (in addition to MongoDB's own `_id`) so URLs and
// API responses stay short and stable; ids come from the `counters` collection.
// Queries are built from objects, never from strings, and every value that comes from a
// request is validated (and coerced to the expected type) first, so user input cannot
// inject query operators.
import { MongoClient } from 'mongodb';
import { config } from '../config.js';
import { ensureIndexes } from './indexes.js';

let client;
let db;
let connecting;

/** Opens the connection once and creates the indexes. Safe to call many times. */
export async function connectDb() {
  if (db) return db;
  connecting ||= (async () => {
    const c = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 5000, appName: 'DawaCheck' });
    try {
      await c.connect();
      const database = c.db(config.mongoDb);
      await ensureIndexes(database);
      client = c;
      db = database;
      return db;
    } catch (err) {
      await c.close().catch(() => {});
      connecting = undefined;
      throw err;
    }
  })();
  return connecting;
}

export function getDb() {
  if (!db) throw new Error('MongoDB is not connected yet. Call connectDb() first.');
  return db;
}

export async function closeDb() {
  const c = client;
  client = undefined;
  db = undefined;
  connecting = undefined;
  if (c) await c.close();
}

export const col = (name) => getDb().collection(name);
export const nowIso = () => new Date().toISOString();

// Documents are returned without MongoDB's internal _id unless a projection asks for it.
const withoutId = (options = {}) => ({ ...options, projection: { _id: 0, ...(options.projection || {}) } });

/** Reserves `count` consecutive ids for a collection and returns the first one. */
export async function nextId(name, count = 1) {
  const doc = await col('counters').findOneAndUpdate(
    { _id: name }, { $inc: { seq: count } }, { upsert: true, returnDocument: 'after' }
  );
  return doc.seq - count + 1;
}

export const q = {
  /** One document or null. */
  one: (name, filter, options) => col(name).findOne(filter, withoutId(options)),
  /** Array of documents. options: { sort, limit, skip, projection } */
  many: (name, filter = {}, options = {}) => {
    const { sort, limit, skip, ...rest } = options;
    let cursor = col(name).find(filter, withoutId(rest));
    if (sort) cursor = cursor.sort(sort);
    if (skip) cursor = cursor.skip(skip);
    if (limit) cursor = cursor.limit(limit);
    return cursor.toArray();
  },
  count: (name, filter = {}) => col(name).countDocuments(filter),
  exists: async (name, filter) => Boolean(await col(name).findOne(filter, { projection: { _id: 1 } })),
  aggregate: (name, pipeline) => col(name).aggregate(pipeline).toArray(),
  /** Inserts one document with a new numeric id and created_at; returns the stored document. */
  insert: async (name, doc) => {
    const full = { id: await nextId(name), created_at: nowIso(), ...doc };
    await col(name).insertOne(full);
    delete full._id;
    return full;
  },
  /** Inserts many documents with consecutive ids; returns them. */
  insertMany: async (name, docs) => {
    if (!docs.length) return [];
    const first = await nextId(name, docs.length);
    const now = nowIso();
    const full = docs.map((d, i) => ({ id: first + i, created_at: now, ...d }));
    await col(name).insertMany(full, { ordered: true });
    for (const d of full) delete d._id;
    return full;
  },
  update: (name, filter, update, options) => col(name).updateOne(filter, update, options),
  updateMany: (name, filter, update) => col(name).updateMany(filter, update),
  remove: (name, filter) => col(name).deleteOne(filter),
  removeMany: (name, filter) => col(name).deleteMany(filter)
};

/** Map of id -> document for the given ids (used instead of SQL joins). */
export async function byIds(name, ids, projection) {
  const unique = [...new Set(ids.filter((v) => v !== null && v !== undefined))];
  if (!unique.length) return new Map();
  const docs = await q.many(name, { id: { $in: unique } }, projection ? { projection } : {});
  return new Map(docs.map((d) => [d.id, d]));
}

/** Escapes text for use inside a regular expression (used for "contains" searches). */
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const containsCi = (s) => ({ $regex: escapeRegex(s), $options: 'i' });
export const startsWithCi = (s) => ({ $regex: '^' + escapeRegex(s), $options: 'i' });

export const COLLECTIONS = [
  'users', 'sessions', 'otp_codes', 'medicines', 'price_history', 'pharmacies', 'pharmacist_applications',
  'stock_reports', 'report_confirmations', 'overcharge_reports', 'saved_medicines', 'restock_alerts',
  'guides', 'search_logs', 'feedback', 'email_outbox', 'csv_imports', 'counters'
];
