import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

// `npm run release` against real git repositories made for the test: a bare "origin" and a clone.
const script = new URL('../../../scripts/release.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const root = mkdtempSync(join(tmpdir(), 'gota-release-test-'));
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const release = (cwd, ...args) => spawnSync('node', [script, ...args], { cwd, env, encoding: 'utf8' });
const commit = (cwd, file, text, message) => {
  writeFileSync(join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', message);
};

let n = 0;
/** A fresh origin and clone: main with one commit, develop two ahead of it, both pushed. */
function repo() {
  n += 1;
  const origin = join(root, `origin${n}`);
  const work = join(root, `work${n}`);
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'clone', '-q', origin, work);
  git(work, 'checkout', '-q', '-b', 'main');
  commit(work, 'VERSION', '0.1.0\n', 'start');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'checkout', '-q', '-b', 'develop');
  commit(work, 'a.txt', 'a', 'one');
  commit(work, 'b.txt', 'b', 'two');
  git(work, 'push', '-q', 'origin', 'develop');
  return { origin, work };
}

after(() => rmSync(root, { recursive: true, force: true }));

test('a dry run says what would happen and changes nothing', () => {
  const { work } = repo();
  const r = release(work, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /v0\.1\.0: main moves forward by 2 commit\(s\)/);
  assert.equal(git(work, 'tag', '--list'), '');
  assert.equal(git(work, 'rev-parse', 'origin/main'), git(work, 'rev-parse', 'main'));
});

test('a release fast-forwards main, tags it, pushes both and returns to develop', () => {
  const { work, origin } = repo();
  const r = release(work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(origin, 'rev-parse', 'main'), git(work, 'rev-parse', 'develop'));
  assert.equal(git(origin, 'tag', '--list'), 'v0.1.0');
  assert.equal(git(origin, 'rev-parse', 'v0.1.0^{commit}'), git(work, 'rev-parse', 'develop'));
  assert.equal(git(work, 'branch', '--show-current'), 'develop');
  // The same version cannot be released twice.
  const again = release(work);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /v0\.1\.0 already exists/);
});

test('it refuses, changing nothing, from the wrong branch, with changes, or with an unpushed develop', () => {
  const { work, origin } = repo();
  git(work, 'checkout', '-q', 'main');
  assert.match(release(work).stderr, /Release from develop/);
  git(work, 'checkout', '-q', 'develop');
  writeFileSync(join(work, 'a.txt'), 'changed');
  assert.match(release(work).stderr, /working tree has changes/);
  git(work, 'checkout', '--', 'a.txt');
  commit(work, 'c.txt', 'c', 'not pushed');
  assert.match(release(work).stderr, /differ/);
  assert.equal(git(origin, 'tag', '--list'), '');
  assert.notEqual(git(origin, 'rev-parse', 'main'), git(work, 'rev-parse', 'develop'));
});

test('it never moves main sideways: a main with its own commit stops the release', () => {
  const { work, origin } = repo();
  const other = join(root, 'other');
  git(root, 'clone', '-q', origin, other);
  git(other, 'checkout', '-q', 'main');
  commit(other, 'hotfix.txt', 'x', 'hotfix on main only');
  git(other, 'push', '-q', 'origin', 'main');
  const r = release(work);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cannot be fast-forwarded/);
  assert.equal(git(origin, 'tag', '--list'), '');
});

test('a VERSION that is not X.Y.Z stops it', () => {
  const { work } = repo();
  commit(work, 'VERSION', 'next\n', 'bad version');
  git(work, 'push', '-q', 'origin', 'develop');
  assert.match(release(work).stderr, /not X\.Y\.Z/);
});
