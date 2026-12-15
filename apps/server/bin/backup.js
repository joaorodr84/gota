// npm run backup [-- <file>]   writes the whole database to one encrypted file
// Default file: backups/gota-<date>-<time>.gotabk. The file is sealed with GOTA_BACKUP_KEY, which is
// not GOTA_FILE_KEY: the file is useless without both, and each is kept apart (docs/backup.md).
import { mkdir, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { backupToFile } from '../src/backup/backup.js';
import { backupKeyFrom } from '../src/backup/format.js';
import { loadConfig } from '../src/config.js';
import { createPool, migrate } from '../src/db.js';

const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const path = process.argv[2] ?? `backups/gota-${stamp}.gotabk`;
const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  const key = backupKeyFrom(process.env.GOTA_BACKUP_KEY, config.fileKey);
  await migrate(pool);
  await mkdir(dirname(path), { recursive: true });
  await backupToFile(pool, key, path, { environment: config.environment });
  console.log(`Backup written to ${path} (${((await stat(path)).size / 1024).toFixed(0)} KB).
It holds nothing readable without GOTA_BACKUP_KEY, and its sealed values need GOTA_FILE_KEY as well.
Check that it can be restored: npm run restore -- --verify ${path}`);
} catch (error) {
  await rm(path, { force: true });
  console.error(`No backup was made. ${error.message}${error.message.includes('GOTA_BACKUP_KEY must be') ? `
Make one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
and add GOTA_BACKUP_KEY=<it> to .env, and keep a copy apart from GOTA_FILE_KEY.` : ''}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
