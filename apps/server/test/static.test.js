// Needs no database, so it runs even where server.test.js is skipped.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadStatic } from '../src/static.js';

test('the web app is loaded from disk', async () => {
  const files = await loadStatic();
  assert.ok(files.has('/'), 'front page');
  assert.ok(files.has('/favicon.svg'));
});
