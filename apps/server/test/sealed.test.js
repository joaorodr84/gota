import assert from 'node:assert/strict';
import { test } from 'node:test';
import { context, openJson, sealJson } from '../src/sealed.js';

const KEY = Buffer.alloc(32, 7);
const value = { name: 'Exemplamina', strength: '20 mg' };

test('a sealed value opens only with its key and for its own account, person and kind', () => {
  const sealed = sealJson(KEY, value, context(1, 2, 'medicine'));
  assert.ok(!sealed.toString('utf8').includes('Exemplamina'));
  assert.deepEqual(openJson(KEY, sealed, context(1, 2, 'medicine')), value);
  for (const other of [context(9, 2, 'medicine'), context(1, 3, 'medicine'), context(1, 2, 'prescription')]) {
    assert.throws(() => openJson(KEY, sealed, other));
  }
  assert.throws(() => openJson(Buffer.alloc(32, 8), sealed, context(1, 2, 'medicine')));
});

test('sealing the same value twice gives different bytes', () => {
  assert.notDeepEqual(sealJson(KEY, value, 'a'), sealJson(KEY, value, 'a'));
});
