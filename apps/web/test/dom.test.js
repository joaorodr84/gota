import assert from 'node:assert/strict';
import { test } from 'node:test';
import { present, replaceWith } from '../public/js/dom.js';

// A page was showing the text "falsefalse" above the menu: `replaceChildren` turns a skipped
// `condition && element` into the string "false".
test('present drops what a condition left behind, and nothing else', () => {
  const node = { nodeType: 1 };
  assert.deepEqual(present([false, node, null, undefined, [false, node], 'text', 0, '']), [node, node, 'text', 0, '']);
});

test('replaceWith never hands a false to the page', () => {
  let received;
  const parent = { replaceChildren: (...nodes) => (received = nodes) };
  const node = { nodeType: 1 };
  replaceWith(parent, 1 > 2 && node, node, [].length > 0 && node);
  assert.deepEqual(received, [node]);
});

test('the views that build lists with a condition in them use it', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const file of ['main.js', 'views/import.js', 'views/med/import.js', 'views/med/prescriptions.js']) {
    const text = await readFile(new URL(`../public/js/${file}`, import.meta.url), 'utf8');
    assert.match(text, /replaceWith\(/, file);
  }
});
