// Needs no database. The data is the invented example of docs/.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { LABS } from '../../web/public/js/model.js';
import { checkImport, IMPORT_LABS } from '../src/import.js';

const example = JSON.parse(await readFile(new URL('../../../docs/report-data.example.json', import.meta.url), 'utf8'));
const changed = (change) => {
  const copy = structuredClone(example);
  change(copy, copy.reports[0].results[0]);
  return checkImport(copy);
};

test('the documented example is accepted without warnings', () => {
  const { problems, reports, earlier } = checkImport(example);
  assert.deepEqual(problems, []);
  assert.deepEqual(reports[0].warnings, []);
  assert.equal(earlier[0].lab, 'labeto');
  assert.deepEqual(earlier[0].warnings, []);
});

test('a file that does not follow the format is refused, saying where', () => {
  for (const [change, expected] of [
    [(d, r) => (r.test = 'constructor'), /results\[0\]\.test: not valid/],
    [(d, r) => (r.unit = 'mmol/L'), /glucose is stored in mg\/dL/],
    [(d, r) => (r.surprise = 1), /results\[0\]\.surprise: unknown field/],
    [(d, r) => delete r.printed, /results\[0\]\.printed: missing/],
    [(d) => (d.reports[0].lab = 'labetto'), /reports\[0\]\.lab: not valid/],
    [(d) => (d.reports[0].collectedOn = '2020-13-40'), /collectedOn: not valid/],
    [(d) => d.reports.push(structuredClone(d.reports[0])), /reports\[1\]: same lab, date and number/],
  ]) {
    assert.match(changed(change).problems.join('\n'), expected);
  }
  assert.ok(checkImport(null).problems.length > 0);
});

test('a value that contradicts its printed text or its flag is warned about', () => {
  assert.match(changed((d, r) => (r.value = 140)).reports[0].warnings.join(), /does not match the printed "104"/);
  assert.match(changed((d, r) => (r.flag = 'normal')).reports[0].warnings.join(), /marked "normal"/);
});

test('earlier values take the lab of the earliest report that printed them', () => {
  const { earlier } = changed((d) => {
    d.reports.push({ ...structuredClone(d.reports[0]), lab: 'chau', collectedOn: '2021-04-01' });
    d.earlierResults[0].takenFrom = ['2021-04-01', '2020-03-10'];
  });
  assert.equal(earlier[0].lab, 'labeto');
  assert.match(changed((d) => (d.earlierResults[0].takenFrom = ['2001-01-01'])).problems.join(), /no report in the file/);
  assert.match(changed((d) => (d.earlierResults[0].results[0].flag = 'high')).problems.join(), /has no reference, flag/);
});

test('urine density is stored on one scale however the file writes it', () => {
  const density = { test: 'urine_density', specimen: 'urine', value: 1.015, comparator: null, unit: null,
    reference: { low: 1.005, high: 1.03 }, flag: 'normal', printed: { value: '1,015', unit: null } };
  const [report] = changed((d) => d.reports[0].results.push(density)).reports;
  assert.deepEqual(report.warnings, []);
  assert.equal(report.results.at(-1).value, 1015);
  assert.deepEqual(report.results.at(-1).reference, { low: 1005, high: 1030 });
});

test('every lab that can be imported has a name on screen', () => {
  for (const id of IMPORT_LABS) assert.ok(LABS[id], id);
});
