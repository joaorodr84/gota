// npm run setup              writes .env and starts Postgres with Docker
// npm run setup -- --no-docker   writes .env only, for a Postgres you already have
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const env = `${root}.env`;

// An existing file is never rewritten: a new GOTA_FILE_KEY would make every stored PDF unreadable.
if (existsSync(env)) {
  console.log('.env already exists and was left as it is.');
} else {
  const password = randomBytes(24).toString('hex');
  writeFileSync(
    env,
    [
      `POSTGRES_PASSWORD=${password}`,
      `DATABASE_URL=postgres://gota:${password}@127.0.0.1:5433/gota`,
      `GOTA_FILE_KEY=${randomBytes(32).toString('hex')}`,
      `GOTA_BACKUP_KEY=${randomBytes(32).toString('hex')}`,
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  console.log('Wrote .env. Keep a copy of GOTA_FILE_KEY and GOTA_BACKUP_KEY in your password manager: without the first the stored PDFs cannot be opened, without the second a backup cannot be.');
}

if (!process.argv.includes('--no-docker')) {
  const started = spawnSync('docker', ['compose', 'up', '-d', '--wait'], { cwd: root, stdio: 'inherit' });
  if (started.status !== 0) {
    console.error('Postgres did not start. Check that Docker is running, then run "npm run setup" again.');
    process.exit(1);
  }
}
console.log('Next: npm run user -- add <name>, then npm start.');
