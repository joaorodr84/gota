// Every name and number here is invented.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dose, perDay } from '../public/js/meds.js';

test('units per day follow the schedule', () => {
  assert.equal(perDay({ kind: 'daily', breakfast: 1, lunch: 0, snack: 0, dinner: 0.5, bedtime: 0 }), 1.5);
  assert.equal(perDay({ kind: 'weekly', amount: 7 }), 1);
  assert.equal(perDay({ kind: 'needed', amount: 2 }), 0);
});

test('doses are written with fractions', () => {
  assert.deepEqual([0.5, 1, 1.5, 0.25, 2, 0.2].map(dose), ['1/2', '1', '1 1/2', '1/4', '2', '0,2']);
});
