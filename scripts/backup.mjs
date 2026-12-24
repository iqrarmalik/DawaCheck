// npm run backup -> writes a copy of every collection to backups/dawacheck-<time>/ (keeps the newest 7)
import { connectDb, closeDb } from '../server/db/index.js';
import { runBackup } from '../server/lib/backup.js';

try {
  await connectDb();
  console.log(`Backup saved: ${await runBackup()}`);
} catch (err) {
  console.error(`Backup failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
