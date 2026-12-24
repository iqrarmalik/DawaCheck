// npm run restore                       -> restore the newest folder in backups/
// npm run restore -- backups/dawacheck-2026-12-17T02-00-00
// Replaces the current contents of every DawaCheck collection with the backup.
import { connectDb, closeDb } from '../server/db/index.js';
import { restoreBackup, latestBackup } from '../server/lib/backup.js';
import { config } from '../server/config.js';

const folder = process.argv[2] || latestBackup();
try {
  if (!folder) throw new Error(`No backups found in ${config.backupDir}. Run "npm run backup" first.`);
  await connectDb();
  const { source, documents } = await restoreBackup(folder);
  console.log(`Restored ${documents} documents into "${config.mongoDb}" from ${source}.`);
} catch (err) {
  console.error(`Restore failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
