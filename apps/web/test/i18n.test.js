import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STRINGS } from '../public/js/i18n.js';

test('both languages have the same keys', () => {
  assert.deepEqual(Object.keys(STRINGS.pt).sort(), Object.keys(STRINGS.en).sort());
});
