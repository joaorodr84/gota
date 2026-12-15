// npm run release [-- --dry-run]
// Cuts a release as CLAUDE.md describes it: main moves to develop by fast-forward only, the tag
// vX.Y.Z (from the VERSION file) is made and both are pushed. Run it only when you mean to ship.
// It stops, changing nothing, at the first thing that is not as a release needs it to be.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const dry = process.argv.includes('--dry-run');
const git = (...args) => {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || result.stdout).trim()}`);
  return result.stdout.trim();
};
const refuse = (message) => {
  console.error(`Not released. ${message}`);
  process.exit(1);
};

const version = readFileSync('VERSION', 'utf8').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) refuse(`VERSION says "${version}", which is not X.Y.Z.`);
const tag = `v${version}`;

try {
  if (git('branch', '--show-current') !== 'develop') refuse('Release from develop.');
  if (git('status', '--porcelain')) refuse('The working tree has changes. Commit or put them away first.');
  git('fetch', '--tags', 'origin');
  if (git('rev-parse', 'develop') !== git('rev-parse', 'origin/develop')) refuse('develop and origin/develop differ. Push or pull first.');
  if (git('tag', '--list', tag)) refuse(`${tag} already exists. Bump the VERSION file first.`);
  if (git('ls-remote', '--tags', 'origin', tag)) refuse(`${tag} already exists on origin.`);
  // main may only move forward: if it holds a commit develop lacks, a person decides, not this script.
  const behind = spawnSync('git', ['merge-base', '--is-ancestor', 'origin/main', 'develop']);
  if (behind.status !== 0) refuse('main has commits that develop does not. It cannot be fast-forwarded: stop and look.');

  const count = git('rev-list', '--count', 'origin/main..develop');
  console.log(`${tag}: main moves forward by ${count} commit(s) to ${git('rev-parse', '--short', 'develop')}.`);
  if (dry) {
    console.log('Dry run: nothing was changed.');
    process.exit(0);
  }
  git('checkout', 'main');
  try {
    git('merge', '--ff-only', 'develop');
    git('push', 'origin', 'main');
    git('tag', '-a', tag, '-m', `Gota ${version}`);
    git('push', 'origin', tag);
  } finally {
    git('checkout', 'develop');
  }
  console.log(`Released ${tag}. A push to main is what deploys it (docs/deploy.md).`);
} catch (error) {
  refuse(error.message);
}
