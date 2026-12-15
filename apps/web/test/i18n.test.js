import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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

// A repeated key in an object silently wins over the first, so one screen's label changes another's.
test('no key is written twice in one language', async () => {
  const source = await readFile(new URL('../public/js/i18n.js', import.meta.url), 'utf8');
  const blocks = source.slice(source.indexOf('pt: {'), source.indexOf('const stored')).split(/\n  en: \{/);
  for (const block of blocks) {
    const keys = [...block.matchAll(/(?:^\s*|, )([A-Za-z_]+): ['"]/gm)].map((m) => m[1]);
    assert.deepEqual(keys.filter((key, i) => keys.indexOf(key) !== i), []);
  }
});
