import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isGuide, medicineParts, parseGuide } from '../src/guide.js';
import { guidePages } from './guide-fixture.js';

test('a guide is read into its fields and items', () => {
  const guide = parseGuide(guidePages());
  assert.deepEqual(guide.warnings, []);
  assert.equal(guide.prescriptionNumber, '0000000000000000001');
  assert.equal(guide.issuedOn, '2030-01-15');
  assert.equal(guide.patientName, 'Maria Exemplo');
  assert.equal(guide.prescriber, 'Dr. Exemplo');
  assert.equal(guide.phone, null);
  assert.equal(guide.software, '2.4.0');
  assert.equal(guide.accessCode, '000000');
  assert.equal(guide.optionCode, '0000');
  assert.equal(guide.items.length, 2);
  assert.deepEqual(guide.items[0], {
    line: 1,
    description: 'Exemplamina [Marca Inventada], 20 mg, Comprimido, Blister - 28 unidade(s)',
    substance: 'Exemplamina',
    brand: 'Marca Inventada',
    strength: '20 mg',
    form: 'Comprimido',
    packaging: 'Blister',
    units: 28,
    instructions: '1 comprimido, diário, duração prolongada',
    quantity: 2,
    validUntil: '2031-01-16',
    maxCost: 3.2,
  });
});

test('a medicine name that wraps onto a second line stays one item', () => {
  const { items } = parseGuide(guidePages());
  assert.equal(items[1].description,
    'Inventazol [Marca Falsa], 150 mg, Comprimido de libertação modificada, Frasco - 30 unidade(s)');
  assert.equal(items[1].instructions, '1.5 comprimidos, diário');
});

test('a missing quantity, code or page is reported, not guessed', () => {
  const noQuantity = guidePages().map((words) => words.filter((w) => !(w.x === 413 && w.y === 205)));
  assert.ok(parseGuide(noQuantity).warnings.includes('item 1: no quantity'));

  const noCode = guidePages().map((words) => words.filter((w) => w.text !== '*000000*'));
  assert.ok(parseGuide(noCode).warnings.includes('access code not found'));

  const twoPages = guidePages({ pages: 2 });
  assert.ok(parseGuide(twoPages).warnings.some((w) => w.includes('2 pages')));
});

test('a description that does not split is reported and kept as printed', () => {
  assert.equal(medicineParts('Exemplamina 20 mg'), null);
  assert.equal(medicineParts('Exemplamina, 20 mg, Comprimido, Blister - 28 unidade(s)').brand, null);
});

test('other documents are not taken for a guide', () => {
  assert.equal(isGuide([[{ x: 1, y: 1, text: 'Análises clínicas' }]]), false);
  assert.throws(() => parseGuide([[]]));
});
