import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flagFor } from '../../parsers/src/engine.js';
import { CATALOG } from '../../parsers/src/catalog.js';
import { buildTests, compareReports, gaugePositions, GROUPS, groupTests } from '../public/js/model.js';

const result = (reportId, over) => ({ reportId, test: 'alt', specimen: 'blood', number: 40, text: null, comparator: null, unit: 'U/L', low: 10, high: 49, ...over });
const history = {
  reports: [
    { id: 1, lab: 'affidea', collectedOn: '2020-01-01' },
    { id: 2, lab: 'testit', collectedOn: '2021-01-01' },
  ],
  results: [result(2, { number: 45, low: null, high: 50 }), result(1, {})],
  references: [
    { id: 7, lab: 'affidea', test: 'alt', unit: 'U/L', low: 10, high: 30, lastSeen: '2019-01-01' },
    { id: 8, lab: 'affidea', test: 'alt', unit: 'U/L', low: 10, high: 42, lastSeen: '2020-01-01' },
  ],
};
const build = (choice) => buildTests(history, { tests: {}, ...choice }, flagFor)[0];

test('each result is judged by its own report unless another is chosen', () => {
  const alt = build({ default: 'report' });
  assert.deepEqual(alt.series.map((m) => m.value), [40, 45]);
  assert.equal(alt.current.flag, 'normal');
});

test('a lab choice uses its latest range, and one test can override it', () => {
  assert.equal(build({ default: 'lab:affidea' }).current.flag, 'high');
  assert.equal(build({ default: 'report', tests: { alt: 'range:7' } }).measurements[0].flag, 'high');
});

test('a choice with no range for the test falls back and says so', () => {
  const alt = build({ default: 'lab:labeto' });
  assert.equal(alt.current.limits.fallback, true);
  assert.equal(alt.current.limits.high, 50);
});

test('one report shows its own values, and only its tests', () => {
  const more = { ...history, results: [...history.results, result(2, { test: 'ast' })] };
  const older = buildTests(more, { default: 'range:7', tests: {} }, flagFor, 1);
  assert.deepEqual(older.map((t) => [t.id, t.current.value, t.current.flag]), [['alt', 40, 'high']]);
  assert.equal(older[0].series.length, 2);
});

test('two reports are compared test by test, with a gap where one lacks it', () => {
  const more = { ...history, results: [...history.results, result(2, { test: 'ast' })] };
  const tests = buildTests(more, { default: 'range:7', tests: {} }, flagFor);
  const rows = compareReports(tests, [1, 2]).map((t) => [t.id, t.sides.map((m) => m && [m.value, m.flag]), t.out]);
  assert.deepEqual(rows, [
    ['alt', [[40, 'high'], [45, 'high']], true],
    ['ast', [null, [40, 'normal']], false],
  ]);
});

test('results in another unit stay out of the series', () => {
  const mixed = { ...history, results: [result(1, { unit: 'other' }), result(2, {})] };
  const [alt] = buildTests(mixed, { default: 'report', tests: {} }, flagFor);
  assert.equal(alt.series.length, 1);
  assert.equal(alt.mixedUnits, true);
});

test('posts and dot stay on the track', () => {
  const at = gaugePositions(500, { low: 10, high: 50 });
  assert.equal(at.value, 1);
  assert.ok(at.low > 0 && at.high < 1);
  assert.equal(gaugePositions('Negativo', { low: null, high: null }), null);
});

test('tests are listed by group', () => {
  assert.deepEqual(groupTests([{ id: 'urine_ph' }, { id: 'alt' }]).map(([g]) => g), ['groupLiver', 'groupUrine']);
});

// A test in no group would be saved and then never shown.
test('every test in the catalogue is in exactly one group', () => {
  for (const id of Object.keys(CATALOG)) {
    assert.equal(GROUPS.filter(([, pattern]) => pattern.test(id)).length, 1, id);
  }
});
