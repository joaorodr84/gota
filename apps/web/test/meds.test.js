// Every name and number here is invented.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dose, isExpired, packagesLeft, perDay } from '../public/js/meds.js';

test('units per day follow the schedule', () => {
  assert.equal(perDay({ kind: 'daily', breakfast: 1, lunch: 0, snack: 0, dinner: 0.5, bedtime: 0 }), 1.5);
  assert.equal(perDay({ kind: 'weekly', amount: 7 }), 1);
  assert.equal(perDay({ kind: 'needed', amount: 2 }), 0);
});

test('doses are written with fractions', () => {
  assert.deepEqual([0.5, 1, 1.5, 0.25, 2, 0.2].map(dose), ['1/2', '1', '1 1/2', '1/4', '2', '0,2']);
});

test('packages left count what was collected before and on visits, and never go below zero', () => {
  const item = { id: 'a', packages: 6, collectedBefore: 1 };
  const visits = [{ items: [{ prescriptionId: 1, itemId: 'a', packages: 2 }, { prescriptionId: 2, itemId: 'a', packages: 9 }] }];
  assert.equal(packagesLeft(visits, 1, item), 3);
  assert.equal(packagesLeft(visits, 2, item), 0);
  assert.equal(isExpired({ validUntil: '2030-01-01' }, '2030-01-01'), false);
  assert.equal(isExpired({ validUntil: '2030-01-01' }, '2030-01-02'), true);
});
