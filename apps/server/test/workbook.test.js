import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMedicationWorkbook, splitName } from '../src/workbook.js';
import { exampleWorkbook } from './make-xlsx.js';

test('a medicine name splits into name, strength and brand', () => {
  assert.deepEqual(splitName('Exemplamina sódica 0,025 mg (Marca)'), { name: 'Exemplamina sódica', strength: '0,025 mg', brand: 'Marca' });
  assert.deepEqual(splitName('Exemplutida, 0.5 mg/0.74 ml'), { name: 'Exemplutida', strength: '0.5 mg/0.74 ml', brand: '' });
  assert.deepEqual(splitName('PARADOL'), { name: 'PARADOL', strength: '', brand: '' });
});

test('the workbook gives medicines and prescriptions, and lists what does not fit', () => {
  const { medicines, prescriptions, warnings } = readMedicationWorkbook(exampleWorkbook());
  assert.equal(medicines.length, 3);
  assert.deepEqual(medicines[0].schedule, { kind: 'daily', breakfast: 1, lunch: 0, snack: 0, dinner: 0.5, bedtime: 0 });
  assert.equal(medicines[0].purpose, 'exemplo & teste');
  assert.equal(medicines[1].schedule.kind, 'needed');
  assert.equal(medicines[2].inUse, false);

  assert.equal(prescriptions.length, 1);
  const [p] = prescriptions;
  assert.equal(p.issuedOn, '2030-01-15');
  assert.deepEqual([p.accessCode, p.optionCode], ['000123', '0045']);
  assert.equal(p.items.length, 2);
  assert.equal(p.items[0].validUntil, '2031-01-15');
  assert.equal(p.items[1].medicine, null);
  assert.deepEqual(warnings.map((w) => w.type), ['as_needed', 'unmatched', 'bad_line']);
});

test('a file that is not the workbook is refused', () => {
  assert.throws(() => readMedicationWorkbook(Buffer.from('not a zip at all, just some text here')));
});
