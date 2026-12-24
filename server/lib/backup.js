// Database backups (NFR-12). Each backup is a folder backups/dawacheck-<timestamp>/ holding one
// Extended JSON file per collection (EJSON keeps MongoDB types such as dates exact).
// Old backups beyond BACKUP_KEEP are deleted. scheduleNightlyBackup() runs one backup every
// night at 02:00 server time while the app is running; `npm run restore` loads one back.
// (MongoDB's own mongodump/mongorestore tools work on the same database too.)
import { mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { BSON } from 'mongodb';
import { config } from '../config.js';
import { getDb, COLLECTIONS } from '../db/index.js';

const { EJSON } = BSON;

export async function runBackup() {
  mkdirSync(config.backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dir = resolve(config.backupDir, `dawacheck-${stamp}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  const db = getDb();
  let documents = 0;
  for (const name of COLLECTIONS) {
    const docs = await db.collection(name).find({}).toArray();
    documents += docs.length;
    writeFileSync(resolve(dir, `${name}.json`), EJSON.stringify(docs, { relaxed: false }));
  }
  writeFileSync(resolve(dir, 'backup-info.json'), JSON.stringify({ database: config.mongoDb, createdAt: new Date().toISOString(), documents }, null, 2));
  const old = readdirSync(config.backupDir).filter((f) => /^dawacheck-/.test(f)).sort().reverse().slice(config.backupKeep);
  for (const f of old) rmSync(resolve(config.backupDir, f), { recursive: true, force: true });
  return dir;
}

/** Replaces every collection with the contents of a backup folder. */
export async function restoreBackup(folder) {
  const dir = resolve(config.backupDir, basename(folder));
  const source = existsSync(resolve(folder, 'backup-info.json')) ? resolve(folder) : dir;
  if (!existsSync(resolve(source, 'backup-info.json'))) throw new Error(`Not a DawaCheck backup folder: ${folder}`);
  const db = getDb();
  let documents = 0;
  for (const name of COLLECTIONS) {
    const file = resolve(source, `${name}.json`);
    if (!existsSync(file)) continue;
    const docs = EJSON.parse(readFileSync(file, 'utf8'), { relaxed: false });
    await db.collection(name).deleteMany({});
    if (docs.length) await db.collection(name).insertMany(docs, { ordered: false });
    documents += docs.length;
  }
  return { source, documents };
}

export function latestBackup() {
  if (!existsSync(config.backupDir)) return null;
  const list = readdirSync(config.backupDir).filter((f) => /^dawacheck-/.test(f)).sort();
  return list.length ? resolve(config.backupDir, list[list.length - 1]) : null;
}

export function scheduleNightlyBackup(hour = 2) {
  const next = new Date();
  next.setHours(hour, 0, 0, 0);
  if (next <= new Date()) next.setDate(next.getDate() + 1);
  const timer = setTimeout(async () => {
    try { console.log(`[backup] saved ${await runBackup()}`); } catch (err) { console.error('[backup] failed:', err.message); }
    scheduleNightlyBackup(hour);
  }, next - new Date());
  timer.unref();
}
