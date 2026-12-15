// Every name here is invented.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPages } from '@gota/parsers';
import { lastChange, tablePdf, tableRows, wrap } from '../public/js/table-pdf.js';

const daily = (name, extra = {}) => ({
  name, strength: '20 mg', brand: 'Marca Inventada', notes: '', inUse: true, updatedOn: '2030-03-07',
  schedule: { kind: 'daily', breakfast: 1, lunch: 0, snack: 0, dinner: 0.5, bedtime: 0 }, ...extra,
});
const medicines = [
  daily('Exemplamina'),
  daily('Inventazol', { schedule: { kind: 'needed', amount: 1 }, updatedOn: '2030-04-01' }),
  daily('Semanalina', { schedule: { kind: 'weekly', amount: 1 } }),
  daily('Parada', { inUse: false }),
];
const read = async (table) => {
  const { bytes, pages } = tablePdf(table);
  return { pages, text: (await extractPages(pdfjs, bytes)).flat().map((w) => w.text).join(' | ') };
};

test('the table lists medicines in use, with S.O.S. and weekly ones written out', async () => {
  const { pages, text } = await read({
    personName: 'Maria Exemplo', healthNumber: '000000000', changedOn: lastChange(medicines), rows: tableRows(medicines),
  });
  assert.equal(pages, 1);
  for (const expected of ['Medicação habitual', 'Maria Exemplo', 'N.º de utente: 000000000', 'Última atualização: 01/04/2030',
    'Pequeno-almoço', 'Exemplamina 20 mg', '(Marca Inventada)', '1/2', '+ 1 (em S.O.S.)', '1 (semanal)']) {
    assert.ok(text.includes(expected), expected);
  }
  assert.ok(!text.includes('Parada'));
});

test('a long list shrinks to stay on one page, and only then takes a second', async () => {
  const many = (n) => ({ personName: 'M', rows: tableRows(Array.from({ length: n }, (_, i) => daily(`Medicamento ${i}`, { brand: '' }))) });
  assert.equal((await read(many(24))).pages, 1);
  assert.ok((await read(many(60))).pages > 1);
});

test('a word wider than its cell is broken, never lost', () => {
  const lines = wrap('Supercalifragilisticoexpialidoso', 40, 10);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(''), 'Supercalifragilisticoexpialidoso');
});
