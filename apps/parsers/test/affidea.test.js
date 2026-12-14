import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReport } from '../src/index.js';
import { byId, page } from './helpers.js';

const report = () =>
  parseReport([
    page(
      [94, [360, 'geral@affidea.pt']],
      [199, [48, 'Data de colheita:'], [117, '02/03/2020 10:00:00']],
      [296, [216, 'Resultado'], [495, 'Resultados Anteriores']],
      [521, [28, 'Eosinófilos'], [215, '0,10'], [237, '('], [245, '1,5%)'], [289, 'x10^9/L'], [375, '0,02-0,50'], [416, '(1-'], [432, '6%)']],
      [700, [215, '1,00'], [289, 'mg/dL'], [384, '0,70'], [403, '-'], [412, '1,30'], [473, '9,99']],
      [703, [18, 'Creatinina']],
      [720, [18, 'Observações:'], [207, 'Texto inventado']],
      [735, [207, 'segunda'], [287, 'linha']],
      [750, [18, 'TGO - Aspartato Aminotransferase'], [211, '40'], [289, 'UI/L'], [403, '<34']],
      [811, [212, 'Para uso exclusivo de profissionais de saúde']],
    ),
  ]);

test('reads values, limits and remarks', () => {
  const parsed = report();
  const r = byId(parsed);
  assert.equal(parsed.collectedOn, '2020-03-02');
  assert.equal(r.eosinophils_pct.value, 1.5);
  assert.deepEqual(r.eosinophils_pct.reference, { low: 1, high: 6 });
  assert.equal(r.creatinine.value, 1);
  assert.equal(r.ast.unit, 'U/L');
  assert.equal(r.ast.flag, 'high');
  assert.equal(parsed.notes.length, 2);
  assert.equal(parsed.notes[1], 'segunda linha');
  assert.deepEqual(parsed.warnings, []);
});

test('refuses a report from an unknown lab', () => {
  assert.throws(() => parseReport([page([10, [10, 'Laboratório Desconhecido']])]), /Unknown lab/);
});
