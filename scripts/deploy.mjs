// node scripts/deploy.mjs [--rollback] [--skip-backup] [--allow-irreversible]
// Deploys the checked-out commit on a host that runs docker-compose.prod.yml (the VPS path in
// docs/deploy.md; a platform that deploys for itself uses its own pre-deploy and health check, and
// runs `node apps/server/bin/migrate.js` as the pre-deploy command).
//
// The order is the point: nothing that is running is touched until the new image has been built, a
// backup exists and the migrations have run. Then the server is replaced and /health must answer;
// if it does not, the previous image is started again and the deploy fails.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// What a migration may not do in a release that can be rolled back: the old server would no longer
// work against the database. Comments are removed first so a note that says "drop" is not a drop.
const IRREVERSIBLE = /\b(drop\s+(table|column|schema|type|index|constraint)|alter\s+table\s+\S+\s+(drop|rename)|alter\s+column\s+\S+\s+(type|set\s+not\s+null)|rename\s+(to|column)|truncate|delete\s+from)\b/i;
export const irreversibleIn = (sql) => IRREVERSIBLE.test(sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''));

export function lastGood(logText) {
  const entries = logText.split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((e) => e.result === 'ok');
  return entries.at(-1) ?? null;
}

const realRun = (command, args, { env = {} } = {}) => {
  const result = spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } });
  return { status: result.status ?? 1, stdout: result.stdout ?? '' };
};

export function deploy({
  args = [],
  run = realRun,
  readFile = (path) => readFileSync(path, 'utf8'),
  fileExists = existsSync,
  log = (entry) => appendFileSync('deploy.log', `${JSON.stringify(entry)}\n`),
  now = () => new Date().toISOString(),
  say = console.log,
} = {}) {
  // Staging runs the same file with its own variables (docs/staging.md): GOTA_ENV_FILE=staging.env.
  const compose = ['compose', '-f', 'docker-compose.prod.yml', '--env-file', process.env.GOTA_ENV_FILE ?? 'prod.env'];
  const withImage = (image) => ({ env: { GOTA_IMAGE: image } });
  const must = (result, what) => {
    if (result.status !== 0) throw new Error(what);
    return result.stdout.trim();
  };
  const up = (image) => run('docker', [...compose, 'up', '-d', '--no-deps', '--wait', '--wait-timeout', '90', 'server'], withImage(image));
  const history = fileExists('deploy.log') ? readFile('deploy.log') : '';
  const previous = lastGood(history);

  if (args.includes('--rollback')) {
    if (!previous) throw new Error('There is no earlier successful deploy to go back to.');
    const entries = history.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.result === 'ok');
    const target = entries.at(-2);
    if (!target) throw new Error('There is only one successful deploy on record: nothing to go back to.');
    say(`Rolling back to ${target.tag}. Migrations are not undone (docs/deploy.md).`);
    if (up(target.image).status !== 0) throw new Error(`${target.tag} did not become healthy either. See docs/runbook.md.`);
    log({ time: now(), tag: target.tag, image: target.image, sha: target.sha, result: 'ok', note: `rollback from ${previous.tag}` });
    return { tag: target.tag, rolledBack: true };
  }

  const version = readFile('VERSION').trim();
  const sha = must(run('git', ['rev-parse', '--short', 'HEAD']), 'git could not say which commit this is');
  if (must(run('git', ['status', '--porcelain']), 'git status failed')) throw new Error('The checkout has changes: deploy a clean commit.');
  const tag = `v${version}-${sha}`;
  const image = `gota:${tag}`;
  if (previous?.sha === sha) throw new Error(`${tag} is already the deployed version.`);

  // Migrations new since the last good deploy, and whether any would break the old version.
  let fresh = [];
  if (previous) {
    fresh = must(run('git', ['diff', '--name-only', '--diff-filter=A', `${previous.sha}..HEAD`, '--', 'apps/server/migrations']), 'git diff failed').split('\n').filter(Boolean);
  }
  const risky = fresh.filter((file) => irreversibleIn(readFile(file)));
  if (risky.length > 0 && !args.includes('--allow-irreversible')) {
    throw new Error(`These migrations cannot be undone, so a rollback would not work: ${risky.join(', ')}. Say so in the commit body, back up, and run again with --allow-irreversible.`);
  }

  say(`Building ${image}`);
  must(run('docker', ['build', '--tag', image, '.']), 'The image did not build. Nothing was changed.');

  if (fresh.length > 0 && !args.includes('--skip-backup')) {
    say('New migrations: taking a backup first.');
    must(run('docker', [...compose, 'run', '--rm', '--no-deps', 'server', 'node', 'apps/server/bin/offsite.js', 'send'], withImage(image)), 'The backup failed, so nothing was changed. Fix it, or run with --skip-backup knowingly.');
  }

  say('Applying migrations with the new image, before the new server starts.');
  must(run('docker', [...compose, 'run', '--rm', '--no-deps', 'server', 'node', 'apps/server/bin/migrate.js'], withImage(image)), 'The migrations failed. The old version is still running.');

  say('Starting the new version and waiting for /health.');
  if (up(image).status !== 0) {
    log({ time: now(), tag, image, sha, result: 'failed' });
    if (previous) {
      say(`${tag} did not become healthy. Starting ${previous.tag} again.`);
      const back = up(previous.image);
      if (back.status !== 0) throw new Error(`${tag} failed and ${previous.tag} would not start either. See docs/runbook.md.`);
      throw new Error(`${tag} did not become healthy. ${previous.tag} is running again; the migrations stay applied.`);
    }
    throw new Error(`${tag} did not become healthy and there is no earlier version.`);
  }
  log({ time: now(), tag, image, sha, version, result: 'ok' });
  return { tag, rolledBack: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { tag, rolledBack } = deploy({ args: process.argv.slice(2) });
    console.log(`${rolledBack ? 'Rolled back to' : 'Deployed'} ${tag}.`);
  } catch (error) {
    console.error(`Deploy failed. ${error.message}`);
    process.exitCode = 1;
  }
}
