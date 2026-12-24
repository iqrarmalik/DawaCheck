// npm run seed            -> load the sample catalog into an empty MongoDB database
// npm run seed:reset      -> DROP the DawaCheck database and rebuild it from scratch
// npm run demo:refresh    -> regenerate sample stock/overcharge reports relative to "now"
import { config } from '../server/config.js';
import { connectDb, closeDb, getDb, q } from '../server/db/index.js';
import { seedIfEmpty, seedActivity } from './seed-data.mjs';

const args = process.argv.slice(2);
try {
  await connectDb();
  if (args.includes('--reset')) {
    await getDb().dropDatabase();
    await closeDb();
    await connectDb(); // recreates the validation rules and indexes
    console.log(`Dropped MongoDB database "${config.mongoDb}".`);
  }
  if (args.includes('--refresh-activity')) {
    await seedActivity();
    console.log('Sample community reports regenerated relative to the current time.');
  } else {
    const counts = await seedIfEmpty({ force: true }); // an explicit "npm run seed" always loads it
    if (counts) console.log(`Seeded ${counts.medicines} medicines, ${counts.pharmacies} pharmacies, ${counts.guides} guides and sample community reports into "${config.mongoDb}".`);
    else console.log(`Database already has ${await q.count('medicines')} medicines - nothing to do. Use "npm run seed:reset" to rebuild.`);
  }
} catch (err) {
  console.error(`Could not seed MongoDB at ${config.mongoUri}: ${err.message}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
