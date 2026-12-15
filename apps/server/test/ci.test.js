import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// The workflow cannot be run here, so the rules that are easy to undo by accident are checked as text.
const workflow = (await readFile(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

test('it runs on every push and every pull request, with read-only access', () => {
  assert.match(workflow, /^on:\n  push:\n  pull_request:\n/m);
  assert.match(workflow, /^permissions:\n  contents: read\n/m);
  assert.doesNotMatch(workflow, /secrets\./);
});

test('it runs npm test with a database, and fails if a database test was skipped', () => {
  assert.match(workflow, /npm test 2>&1 \| tee test\.log/);
  assert.match(workflow, /TEST_DATABASE_URL: postgres:\/\/gota:ci-only-password@127\.0\.0\.1/);
  assert.match(workflow, /skipped \[1-9\]/);
});

test('it builds the image from the Dockerfile and calls /health', () => {
  assert.match(workflow, /docker build --tag gota:ci \./);
  assert.match(workflow, /\/health/);
  assert.match(workflow, /docker-compose\.prod\.yml config/);
});

test('it fails when anything real could be tracked', () => {
  assert.match(workflow, /pdf\|dump\|gotabk\|env/);
});

test('the three jobs are named as docs/ci.md tells the owner to require them', async () => {
  const doc = await readFile(new URL('../../../docs/ci.md', import.meta.url), 'utf8');
  for (const name of ['No real data is tracked', 'npm test', 'The image builds and answers /health']) {
    assert.ok(workflow.includes(`name: ${name}`), `${name} in the workflow`);
    assert.ok(doc.includes(`**${name}**`), `${name} in the doc`);
  }
});

test('every action is pinned to a commit and the base image to a version and a digest', async () => {
  const { readdir } = await import('node:fs/promises');
  const dir = new URL('../../../.github/workflows/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.yml'))) {
    const text = await readFile(new URL(name, dir), 'utf8');
    for (const [, ref] of text.matchAll(/^\s*- uses: (\S+)/gm)) {
      assert.match(ref, /@[0-9a-f]{40}$/, `${name}: ${ref} is not pinned to a commit`);
    }
  }
  const dockerfile = await readFile(new URL('../../../Dockerfile', import.meta.url), 'utf8');
  assert.match(dockerfile, /^FROM node:\d+\.\d+\.\d+-bookworm-slim@sha256:[0-9a-f]{64}$/m);
});
