// npm run backup:send     makes a backup, sends it off the host, checks it arrived, prunes old ones
// npm run backup:check    fetches the newest one and restores it into a scratch schema (monthly)
// npm run backup:status   fails if there is no backup, or the newest is older than 36 hours
// Each exits 1 on any failure, with the reason on stderr and nothing readable in it: that is what a
// scheduler's failure alert (GOTA-81) listens to. Setup and schedule: docs/backup.md.
import { backupKeyFrom } from '../src/backup/format.js';
import { destinationFromEnv } from '../src/backup/destination.js';
import { checkNewest, sendBackup, status } from '../src/backup/offsite.js';
import { loadConfig } from '../src/config.js';
import { createPool, migrate } from '../src/db.js';

const [command] = process.argv.slice(2);
const show = (counts) => Object.entries(counts).forEach(([name, n]) => console.log(`  ${String(n).padStart(6)}  ${name}`));

try {
  if (!['send', 'check', 'status'].includes(command)) {
    console.error('Usage: backup:send | backup:check | backup:status');
    process.exit(2);
  }
  const destination = destinationFromEnv();
  if (command === 'status') {
    const maxAgeHours = Number(process.env.GOTA_BACKUP_MAX_AGE_HOURS ?? 36);
    const latest = await status({ destination, maxAgeHours });
    console.log(`Newest backup: ${latest.name}, ${latest.hours} hours old.`);
  } else {
    const config = loadConfig();
    const key = backupKeyFrom(process.env.GOTA_BACKUP_KEY, config.fileKey);
    if (command === 'send') {
      const pool = createPool(config.databaseUrl);
      try {
        await migrate(pool);
        const keepDays = Number(process.env.GOTA_BACKUP_KEEP_DAYS ?? 30);
        const result = await sendBackup({ pool, key, destination, keepDays, environment: config.environment });
        console.log(`Sent ${result.name} (${(result.size / 1024).toFixed(0)} KB) to ${destination.description}.`);
        console.log(`Kept ${result.kept}; removed ${result.removed.length} older than ${keepDays} days.`);
      } finally {
        await pool.end();
      }
    } else {
      const result = await checkNewest({ destination, databaseUrl: config.databaseUrl, key, fileKey: config.fileKey, environment: config.environment });
      console.log(`Restored ${result.name} into a scratch schema:`);
      show(result.counts);
      console.log('Sealed values opened with GOTA_FILE_KEY:');
      show(result.sealed);
      console.log('Every row count matches and the scratch schema is gone.');
    }
  }
} catch (error) {
  console.error(`Failed. ${error.message}`);
  process.exitCode = 1;
}
