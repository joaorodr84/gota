import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../../', import.meta.url);
const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
const inGit = git('rev-parse', '--git-dir').status === 0;

test('.gitattributes keeps text files LF whatever the machine\'s autocrlf says', async () => {
  const text = (await readFile(new URL('.gitattributes', root), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(text, /^\* text=auto eol=lf$/m);
  for (const type of ['pdf', 'gotabk', 'woff2']) assert.match(text, new RegExp(`^\\*\\.${type} binary$`, 'm'));
});

test('no file in the repository has CRLF line endings', { skip: !inGit && 'not a git checkout' }, () => {
  const { stdout } = git('ls-files', '--eol');
  const crlf = stdout.split('\n').filter((line) => /^i\/(crlf|mixed)/.test(line.trim()));
  assert.deepEqual(crlf, []);
});
