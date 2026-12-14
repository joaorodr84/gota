import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ticks } from '../public/js/chart.js';

test('the axis uses round steps that cover the data', () => {
  assert.deepEqual(ticks(0, 95), [0, 50, 100]);
  assert.deepEqual(ticks(0.05, 1.5), [0, 0.5, 1, 1.5]);
});
