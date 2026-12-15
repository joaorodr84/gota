import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploy, irreversibleIn, lastGood } from '../../../scripts/deploy.mjs';

// The deploy script is given a fake `docker` and `git`, so its order and its failures are tested
// without either. What the real commands do is for the first run on a host to show.

const ok = (stdout = '') => ({ status: 0, stdout });
const bad = { status: 1, stdout: '' };

/** A fake world: `fails` lists command fragments that fail, `files` what readFile returns. */
function world({ fails = [], sha = 'abc1234', dirty = '', newMigrations = '', files = {}, log = '', version = '0.2.0' } = {}) {
  const calls = [];
  const written = [];
  const run = (command, args, options = {}) => {
    const line = `${command} ${args.join(' ')}${options.env?.GOTA_IMAGE ? ` [${options.env.GOTA_IMAGE}]` : ''}`;
    calls.push(line);
    if (fails.some((f) => line.includes(f))) return bad;
    if (line.startsWith('git rev-parse')) return ok(`${sha}\n`);
    if (line.startsWith('git status')) return ok(dirty);
    if (line.startsWith('git diff')) return ok(newMigrations);
    return ok();
  };
  const readFile = (path) => (path === 'VERSION' ? `${version}\n` : path === 'deploy.log' ? log : files[path] ?? '');
  return {
    calls, written,
    options: { run, readFile, fileExists: (p) => p === 'deploy.log' && log !== '', log: (e) => written.push(e), now: () => 'T', say() {} },
  };
}
const entry = (tag, sha, result = 'ok') => JSON.stringify({ time: 'T', tag, image: `gota:${tag}`, sha, result });
const at = (calls, text) => calls.findIndex((c) => c.includes(text));

test('a deploy builds, then migrates, then replaces the server, and writes down what it deployed', () => {
  const w = world();
  assert.deepEqual(deploy({ ...w.options }), { tag: 'v0.2.0-abc1234', rolledBack: false });
  const [build, migrate, start] = [at(w.calls, 'docker build'), at(w.calls, 'migrate.js'), at(w.calls, 'up -d')];
  assert.ok(build >= 0 && build < migrate && migrate < start, w.calls.join('\n'));
  assert.match(w.calls[migrate], /\[gota:v0\.2\.0-abc1234\]/);
  assert.match(w.calls[start], /--wait --wait-timeout 90 server \[gota:v0\.2\.0-abc1234\]/);
  assert.deepEqual(w.written.map((e) => [e.tag, e.result, e.version]), [['v0.2.0-abc1234', 'ok', '0.2.0']]);
});

test('an image that does not build changes nothing', () => {
  const w = world({ fails: ['docker build'] });
  assert.throws(() => deploy({ ...w.options }), /did not build. Nothing was changed/);
  assert.equal(at(w.calls, 'up -d'), -1);
  assert.deepEqual(w.written, []);
});

test('a failed migration stops the deploy before the server is touched', () => {
  const w = world({ fails: ['migrate.js'], log: `${entry('v0.1.0-1111111', '1111111')}\n` });
  assert.throws(() => deploy({ ...w.options }), /migrations failed. The old version is still running/);
  assert.equal(at(w.calls, 'up -d'), -1);
  assert.deepEqual(w.written, []);
});

test('a server that is not healthy puts the previous image back and fails the deploy', () => {
  const w = world({ fails: ['up -d --no-deps --wait --wait-timeout 90 server [gota:v0.2.0'], log: `${entry('v0.1.0-1111111', '1111111')}\n` });
  assert.throws(() => deploy({ ...w.options }), /v0\.1\.0-1111111 is running again; the migrations stay applied/);
  const starts = w.calls.filter((c) => c.includes('up -d'));
  assert.equal(starts.length, 2);
  assert.match(starts[1], /\[gota:v0\.1\.0-1111111\]/);
  assert.deepEqual(w.written.map((e) => e.result), ['failed']);
});

test('when the previous image will not start either, it says so and points at the runbook', () => {
  const w = world({ fails: ['up -d'], log: `${entry('v0.1.0-1111111', '1111111')}\n` });
  assert.throws(() => deploy({ ...w.options }), /would not start either. See docs\/runbook.md/);
});

test('a first deploy that is not healthy says there is nothing to go back to', () => {
  const w = world({ fails: ['up -d'] });
  assert.throws(() => deploy({ ...w.options }), /no earlier version/);
});

test('a deploy of the version already running, or of a dirty checkout, is refused', () => {
  assert.throws(() => deploy({ ...world({ log: `${entry('v0.2.0-abc1234', 'abc1234')}\n` }).options }), /already the deployed version/);
  assert.throws(() => deploy({ ...world({ dirty: ' M a.txt' }).options }), /has changes/);
});

test('a migration that cannot be undone is refused unless it is allowed, and a failed one is not "previous"', () => {
  const files = { 'apps/server/migrations/008_x.sql': '-- drop is only a word here\nalter table person drop column name;' };
  const log = `${entry('v0.1.0-1111111', '1111111')}\n${entry('v0.1.5-2222222', '2222222', 'failed')}\n`;
  const w = world({ newMigrations: 'apps/server/migrations/008_x.sql\n', files, log });
  assert.throws(() => deploy({ ...w.options }), /cannot be undone.*008_x\.sql.*--allow-irreversible/);
  assert.equal(at(w.calls, 'docker build'), -1);
  assert.match(w.calls.find((c) => c.startsWith('git diff')), /1111111\.\.HEAD/);
  const allowed = world({ newMigrations: 'apps/server/migrations/008_x.sql\n', files, log });
  assert.equal(deploy({ ...allowed.options, args: ['--allow-irreversible', '--skip-backup'] }).tag, 'v0.2.0-abc1234');
});

test('new migrations take a backup first, and a failed backup stops the deploy before they run', () => {
  const files = { 'apps/server/migrations/008_x.sql': 'alter table person add column nickname text;' };
  const log = `${entry('v0.1.0-1111111', '1111111')}\n`;
  const w = world({ newMigrations: 'apps/server/migrations/008_x.sql\n', files, log });
  deploy({ ...w.options });
  assert.ok(at(w.calls, 'offsite.js send') > at(w.calls, 'docker build') && at(w.calls, 'offsite.js send') < at(w.calls, 'migrate.js'));
  const failing = world({ newMigrations: 'apps/server/migrations/008_x.sql\n', files, log, fails: ['offsite.js send'] });
  assert.throws(() => deploy({ ...failing.options }), /backup failed, so nothing was changed/);
  assert.equal(at(failing.calls, 'migrate.js'), -1);
  const skipped = world({ newMigrations: 'apps/server/migrations/008_x.sql\n', files, log });
  deploy({ ...skipped.options, args: ['--skip-backup'] });
  assert.equal(at(skipped.calls, 'offsite.js'), -1);
  // No new migration, no backup.
  const quiet = world({ log });
  deploy({ ...quiet.options });
  assert.equal(at(quiet.calls, 'offsite.js'), -1);
});

test('a rollback starts the version before the current one, and refuses with nothing to go back to', () => {
  const log = `${entry('v0.1.0-1111111', '1111111')}\n${entry('v0.2.0-abc1234', 'abc1234')}\n`;
  const w = world({ log });
  assert.deepEqual(deploy({ ...w.options, args: ['--rollback'] }), { tag: 'v0.1.0-1111111', rolledBack: true });
  assert.match(w.calls.at(-1), /up -d.*\[gota:v0\.1\.0-1111111\]/);
  assert.equal(at(w.calls, 'docker build'), -1);
  assert.match(w.written[0].note, /rollback from v0\.2\.0-abc1234/);
  assert.throws(() => deploy({ ...world({ log: `${entry('v0.1.0-1111111', '1111111')}\n` }).options, args: ['--rollback'] }), /only one successful deploy/);
  assert.throws(() => deploy({ ...world().options, args: ['--rollback'] }), /no earlier successful deploy/);
});

test('what counts as a migration that cannot be undone', () => {
  for (const sql of ['drop table x;', 'ALTER TABLE a DROP COLUMN b', 'alter table a rename to b', 'alter table a alter column b type text', 'truncate a', 'delete from a', 'alter table a alter column b set not null']) {
    assert.equal(irreversibleIn(sql), true, sql);
  }
  for (const sql of ['create table x (id int);', 'alter table a add column b text;', 'create index on a (b);', '/* drop table */ select 1', '-- delete from a']) {
    assert.equal(irreversibleIn(sql), false, sql);
  }
  assert.equal(lastGood(`${entry('a', '1')}\n${entry('b', '2', 'failed')}\n`).tag, 'a');
  assert.equal(lastGood(''), null);
});

test('the deploy workflow does nothing until a host is configured, and deploys the commit CI passed', async () => {
  const { readFile } = await import('node:fs/promises');
  const workflow = (await readFile(new URL('../../../.github/workflows/deploy.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(workflow, /workflow_run:\n    workflows: \[CI\]\n    types: \[completed\]\n    branches: \[main, develop\]/);
  assert.match(workflow, /if: github\.event\.workflow_run\.head_branch == 'main' && github\.event\.workflow_run\.conclusion == 'success' && vars\.GOTA_DEPLOY_HOST != ''/);
  // Staging: develop only, its own host, its own key, never the production one.
  const staging = workflow.slice(workflow.indexOf('\n  staging:'));
  assert.match(staging, /head_branch == 'develop'.*vars\.GOTA_STAGING_HOST != ''/);
  assert.match(staging, /secrets\.GOTA_STAGING_KEY/);
  assert.doesNotMatch(staging, /GOTA_DEPLOY_/);
  assert.match(staging, /GOTA_ENV_FILE=staging\.env node scripts\/deploy\.mjs --skip-backup/);
  assert.match(workflow, /--detach \$\{\{ github\.event\.workflow_run\.head_sha \}\}/);
  assert.match(workflow, /StrictHostKeyChecking=yes/);
  assert.doesNotMatch(workflow, /ssh-keyscan/);
  assert.match(workflow, /cancel-in-progress: false/);
});

test('the server image can be chosen by tag, so a rollback is starting an earlier one', async () => {
  const { readFile } = await import('node:fs/promises');
  const compose = await readFile(new URL('../../../docker-compose.prod.yml', import.meta.url), 'utf8');
  assert.match(compose, /image: \$\{GOTA_IMAGE:-gota:local\}/);
});
