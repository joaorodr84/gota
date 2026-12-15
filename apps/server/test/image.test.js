import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// No Docker here: CI builds the image (GOTA-78). These tests only keep the rules that would be easy
// to undo by accident when someone edits the two files.
const read = (name) => readFile(new URL(`../../../${name}`, import.meta.url), 'utf8');
const lines = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));

test('.dockerignore keeps secrets and real data out of the image', async () => {
  const ignored = lines(await read('.dockerignore'));
  for (const entry of ['.env*', 'data/', 'user-data/', '*.pdf', '*.dump']) {
    assert.ok(ignored.includes(entry), `${entry} must be ignored`);
  }
});

test('the image runs as a non-root user and carries no secret', async () => {
  const dockerfile = lines(await read('Dockerfile'));
  const users = dockerfile.filter((line) => line.startsWith('USER '));
  assert.deepEqual(users, ['USER node']);
  assert.ok(dockerfile.indexOf('USER node') < dockerfile.findIndex((line) => line.startsWith('CMD ')));
  assert.equal(dockerfile.some((line) => /^(ENV|ARG)\s+(GOTA_FILE_KEY|DATABASE_URL|POSTGRES_PASSWORD|GOTA_SMTP_URL)/.test(line)), false);
  assert.equal(dockerfile.some((line) => /^COPY\s.*\.env/.test(line)), false);
});

test('production installs leave out development dependencies, and the health check uses /health', async () => {
  const dockerfile = (await read('Dockerfile'));
  assert.match(dockerfile, /npm ci --omit=dev/);
  assert.match(dockerfile, /HEALTHCHECK[\s\S]*\/health/);
  assert.match(dockerfile, /tesseract-ocr-por/);
});
