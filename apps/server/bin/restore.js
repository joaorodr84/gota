// npm run restore -- --verify <file>   loads the file into a scratch schema, checks it, drops it
// npm run restore -- <file>            loads the file into the EMPTY database in DATABASE_URL
// A restore never merges into data and never overwrites: a database that has rows is refused.
import { restoreFromFile, verifyBackupFile } from '../src/backup/backup.js';
import { backupKeyFrom } from '../src/backup/format.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { claimInstance } from '../src/environment.js';

const args = process.argv.slice(2);
const verify = args.includes('--verify');
const path = args.find((a) => !a.startsWith('--'));
const show = (counts) => Object.entries(counts).forEach(([name, n]) => console.log(`  ${String(n).padStart(6)}  ${name}`));

if (!path) {
  console.error('Usage: npm run restore -- [--verify] <file>');
  process.exit(2);
}
try {
  const config = loadConfig();
  const key = backupKeyFrom(process.env.GOTA_BACKUP_KEY, config.fileKey);
  if (verify) {
    const { counts, sealed } = await verifyBackupFile(config.databaseUrl, key, config.fileKey, path, { environment: config.environment });
    show(counts);
    console.log('Sealed values opened with GOTA_FILE_KEY:');
    show(sealed);
    console.log('The backup restores, every row count matches, and nothing real was touched.');
  } else {
    const pool = createPool(config.databaseUrl);
    try {
      await claimInstance(pool, config.environment);
      show(await restoreFromFile(pool, key, path, { environment: config.environment }));
    } finally {
      await pool.end();
    }
    console.log('Restored. Start the server and sign in again: sessions are not kept in a backup.');
  }
} catch (error) {
  console.error(`Nothing was restored. ${error.message}`);
  process.exitCode = 1;
}
