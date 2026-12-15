import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATALOG, flagFor, toNumber } from '@gota/parsers';
import { scanData } from '../public/js/scan-data.js';

const { emptyRow, reportFile, rowProblem, rowsFromParsed } = scanData({ CATALOG, flagFor, toNumber });

const parsed = {
  test: 'glucose', specimen: 'blood', value: 91.5, comparator: null, unit: 'mg/dL',
  reference: { low: 70, high: 110 }, flag: 'normal', printed: { value: '91,5', unit: 'mg/dL' },
};
const head = { person: { name: 'Ana Exemplo' }, lab: 'labeto', collectedOn: '2030-05-06', reportNumber: ' 12 ', requestedBy: '' };

test('a row OCR read starts unticked and keeps what was printed', () => {
  const [row] = rowsFromParsed([parsed]);
  assert.equal(row.value, '91,5');
  assert.equal(row.checked, false);
  assert.equal(rowProblem(row, [row]), 'scanUnchecked');
  const [saved] = reportFile({ ...head, rows: [{ ...row, checked: true }] }).reports[0].results;
  assert.deepEqual(saved.printed, parsed.printed);
});

test('a corrected value is what was typed, judged again', () => {
  const row = { ...rowsFromParsed([parsed])[0], value: '191,5', checked: true };
  const report = reportFile({ ...head, rows: [row] }).reports[0];
  assert.equal(report.results[0].value, 191.5);
  assert.equal(report.results[0].flag, 'high');
  assert.deepEqual(report.results[0].printed, { value: '191,5', unit: null });
  assert.equal(report.reportNumber, '12');
  assert.equal(report.source, 'read from a scan');
});

test('a typed row takes its unit from the catalogue, and text has none', () => {
  const rows = [
    { ...emptyRow(), test: 'crp', value: '< 0,5' },
    { ...emptyRow(), test: 'urine_glucose', value: 'Negativo' },
  ];
  const [crp, urine] = reportFile({ ...head, rows }).reports[0].results;
  assert.equal(crp.comparator, '<');
  assert.equal(crp.value, 0.5);
  assert.ok(crp.unit);
  assert.equal(urine.value, 'Negativo');
  assert.equal(urine.unit, null);
  assert.equal(urine.reference, null);
});

test('a row says what is wrong with it', () => {
  const row = { ...emptyRow(), test: 'glucose', value: '90', checked: true };
  assert.equal(rowProblem(row, [row]), null);
  assert.equal(rowProblem({ ...row, test: '' }, [row]), 'scanNoTest');
  assert.equal(rowProblem({ ...row, value: ' ' }, [row]), 'scanNoValue');
  assert.equal(rowProblem({ ...row, low: '120', high: '70' }, [row]), 'scanBadLimit');
  assert.equal(rowProblem({ ...row, high: 'x' }, [row]), 'scanBadLimit');
  assert.equal(rowProblem(row, [row, { ...row }]), 'scanTwice');
});
