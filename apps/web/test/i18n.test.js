import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STRINGS, formatDate, setLanguage } from '../public/js/i18n.js';

test('both languages have the same keys', () => {
  assert.deepEqual(Object.keys(STRINGS.pt).sort(), Object.keys(STRINGS.en).sort());
});

test('a day below 10 is written with two digits in both languages', () => {
  for (const language of ['en', 'pt']) {
    setLanguage(language);
    assert.match(formatDate('2026-04-07'), /^07\D/);
    assert.match(formatDate('2026-04-07', 'long'), /^07\D/);
  }
});
