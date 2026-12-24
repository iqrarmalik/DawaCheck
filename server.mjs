/** DawaCheck web server. Run: npm start  (or npm run dev to restart on file changes) */
import { createApp } from './server/app.js';
import { config } from './server/config.js';
import { connectDb, closeDb, q } from './server/db/index.js';
import { seedIfEmpty } from './scripts/seed-data.mjs';
import { scheduleNightlyBackup } from './server/lib/backup.js';

try {
  await connectDb();
} catch (err) {
  console.error(`\n[db] Could not connect to MongoDB at ${config.mongoUri}\n     ${err.message}\n`);
  console.error('     Make sure MongoDB Community Server is running:');
  console.error('       Windows: open "Services", find "MongoDB Server (MongoDB)" and click Start');
  console.error('                (or run "net start MongoDB" in an administrator terminal).');
  console.error('       macOS:   brew services start mongodb-community');
  console.error('       Linux:   sudo systemctl start mongod');
  console.error('     To use another server (e.g. MongoDB Atlas), set MONGODB_URI in the .env file.\n');
  process.exit(1);
}
console.log(`[db] Connected to MongoDB, database "${config.mongoDb}".`);

const seeded = await seedIfEmpty();
if (seeded) console.log(`[seed] Empty database detected - loaded ${seeded.medicines} medicines, ${seeded.pharmacies} pharmacies and ${seeded.guides} guides into MongoDB.`);
else if (await q.count('medicines') === 0) console.log('[seed] The database is empty. Add medicines in Admin > Price upload, or run "npm run seed" to load the sample dataset.');
if (!await q.exists('users', { role: 'admin' })) {
  console.log('[setup] No admin account yet. Create one with:  npm run create-admin -- --email you@example.com');
}
scheduleNightlyBackup();

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`DawaCheck running at http://localhost:${config.port}/  (${config.env} mode)`);
  if (!config.smtp.host) console.log('[mail] SMTP not configured - emails are printed here and stored in the admin email outbox.');
});

// Close the MongoDB connection cleanly on Ctrl+C or when the host stops the app.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close();
    closeDb().finally(() => process.exit(0));
  });
}
