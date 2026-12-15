import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flagFor } from '../../parsers/src/engine.js';
import { CATALOG } from '../../parsers/src/catalog.js';
import { buildTests, changeBetween, compareReports, countCrossings, gaugePositions, GROUPS, groupTests, previousReport, timeBetween } from '../public/js/model.js';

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
  assert.deepEqual(compareReports(tests, [1, 2]).map((t) => t.change?.delta ?? null), [5, null]);
  assert.deepEqual(rows, [
    ['alt', [[40, 'high'], [45, 'high']], true],
    ['ast', [null, [40, 'normal']], false],
  ]);
});

const side = (value, over) => ({ value, unit: 'U/L', comparator: null, flag: 'normal', limits: { low: 10, high: 49 }, ...over });

test('a change between two exact numbers carries the difference and the crossing', () => {
  assert.deepEqual(changeBetween(side(40), side(60, { flag: 'high' })), { delta: 20, percent: 50, crossed: 'high', limitsDiffer: false, reason: null });
  assert.equal(changeBetween(side(60, { flag: 'high' }), side(40)).crossed, 'back');
  assert.equal(changeBetween(side(5, { flag: 'low' }), side(60, { flag: 'high' })).crossed, 'high');
  assert.equal(changeBetween(side(60, { flag: 'high' }), side(70, { flag: 'high' })).crossed, null);
  assert.equal(changeBetween(side(14.1), side(14.2)).delta, 0.1);
  assert.equal(changeBetween(side(50, { unit: '%' }), side(60, { unit: '%' })).percent, null);
  assert.equal(changeBetween(side(0), side(2)).percent, null);
  assert.equal(changeBetween(side(40), null), null);
});

test('no difference is worked out where two results cannot be subtracted', () => {
  const units = changeBetween(side(5), side(90, { unit: 'other', limits: { low: 70, high: 100 } }));
  assert.deepEqual([units.delta, units.reason, units.limitsDiffer], [null, 'units', false]);
  assert.equal(changeBetween(side(4, { comparator: '<' }), side(6)).reason, 'bound');
  assert.equal(changeBetween(side('Negativo'), side('Negativo')).reason, 'same');
  assert.equal(changeBetween(side('Negativo'), side('Positivo')).reason, 'different');
  assert.equal(changeBetween(side(40), side(40, { flag: 'high', limits: { low: 10, high: 30 } })).limitsDiffer, true);
});

test('crossings are counted over the tests both reports have', () => {
  const rows = [{ crossed: 'high' }, { crossed: 'low' }, { crossed: 'back' }, { crossed: null }, null].map((change) => ({ change }));
  assert.deepEqual(countCrossings(rows), { out: 2, back: 1, none: 1 });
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

test('the previous report skips earlier-value entries, and the first report has none', () => {
  const reports = [
    { id: 3, collectedOn: '2030-06-01' },
    { id: 1, collectedOn: '2030-01-01' },
    { id: 2, collectedOn: '2030-03-01', earlier: true },
  ];
  assert.equal(previousReport(reports, 3).id, 1);
  assert.equal(previousReport(reports, 1), null);
});

test('time between reports is said in days, months or years', () => {
  assert.deepEqual(timeBetween('2030-01-01', '2030-01-31'), { unit: 'days', count: 30 });
  assert.deepEqual(timeBetween('2030-01-01', '2030-07-02'), { unit: 'months', count: 6 });
  assert.deepEqual(timeBetween('2030-01-01', '2033-01-01'), { unit: 'years', count: 3 });
});
