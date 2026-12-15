// The 2023 and 2025 layouts of LABETO, with invented values.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReport } from '../src/index.js';
import { byId, page } from './helpers.js';

const header = [
  [89, [288, 'Exmº. Senhor']],
  [101, [101, 'L A B E T O'], [288, 'Pessoa Exemplo']],
  [114, [288, 'NºBenef. 000000000']],
  [126, [288, 'NºComp. 2222222']],
  // The sample date sits a few points above its label, the report date below it.
  [148, [332, '05/06/2023']],
  [153, [288, 'Data Colheita']],
  [159, [332, '07/06/2023']],
  [175, [288, 'Análises pedidas por: Sr.(a) Dr.(a)'], [406, 'MEDICO EXEMPLO']],
  [178, [471, '*XX000*']],
  [210, [251, 'Resultados'], [333, 'Unidades']],
];

const parsed = () =>
  parseReport([
    page(
      ...header,
      [251, [256, 'Hematologia'], [468, '01/01/2022']],
      [290, [29, 'Eritrograma'], [99, '(Impedância/Colorimetria'], [236, 'Lauril de Sódio)']],
      // The exponent is missing from the text, and the history column follows the reference.
      [300, [42, 'Leucócitos'], [248, '5,00'], [328, 'x10 /L'], [385, '4,00'], [410, '-'], [422, '10,00'], [471, '9,99']],
      [313, [42, 'V.G.M.'], [243, '90,00'], [328, 'fL'], [380, '80,00'], [410, '-'], [422, '99,00'], [470, '70,00']],
      [400, [31, 'Hemoglobina Glicada(HbA1c)(Capilaridade)']],
      [412, [42, 'HbA1c (NGSP/DCCT)'], [238, '5,0'], [318, '%'], [390, '4,0'], [410, '-'], [422, '5,6']],
      [423, [238, '5,7 - 6,4 Risco de Diabetes mellitus']],
      [460, [24, 'Gama-GT (IFCC modificado)'], [238, '20'], [318, 'U/L']],
      [472, [272, '14 a 17 Anos : < 45']],
      [484, [272, '> 17 Anos : < 73']],
      [520, [24, 'PSA Total-Ag.Específico Prostático (QL)']],
      [532, [38, 'Resultado'], [238, '0,50'], [318, 'ng/mL'], [409, '<'], [419, '4,00']],
    ),
    page(
      ...header,
      [252, [282, 'URINA'], [468, '01/01/2022']],
      // The value is printed 6 points above its name.
      [349, [239, '1,020'], [318, '{Spec grav}']],
      [355, [38, 'Densidade']],
      [440, [38, 'Leucócitos'], [249, '<4,0'], [291, '<17,6'], [318, '/μL'], [380, '< 6,5'], [410, '-'], [422, '< 28,6']],
      [504, [258, 'MICROBIOLOGIA']],
      [550, [38, 'Leucócitos'], [249, '<4,0'], [291, '<17,6'], [318, '/μL'], [380, '< 6,5'], [410, '-'], [422, '< 28,6']],
      [614, [38, 'Exame Cultural'], [239, 'Negativo']],
    ),
  ]);

test('reads the newer layouts without warnings', () => {
  const report = parsed();
  assert.deepEqual(report.warnings, []);
  assert.equal(report.collectedOn, '2023-06-05');
  assert.equal(report.patient.name, 'Pessoa Exemplo');
  assert.equal(report.requestedBy, 'MEDICO EXEMPLO');
});

test('ignores the history column and recovers the lost exponent', () => {
  const r = byId(parsed());
  assert.equal(r.leucocytes.unit, '10^9/L');
  assert.deepEqual(r.leucocytes.reference, { low: 4, high: 10 });
  assert.equal(r.mcv.value, 90);
});

test('takes the adult limit and the test named by a heading', () => {
  const r = byId(parsed());
  assert.equal(r.hba1c.value, 5);
  assert.deepEqual(r.ggt.reference, { low: null, high: 73 });
  assert.equal(r.psa_total.value, 0.5);
});

test('reads a value printed above its name, and a repeated sediment once', () => {
  const report = parsed();
  assert.equal(byId(report).urine_density.value, 1020);
  assert.equal(report.results.filter((r) => r.test === 'urine_leucocytes').length, 1);
  assert.equal(byId(report).urine_culture.value, 'Negativo');
});

test('a Chau report is its own lab although it shares the template', () => {
  const report = parseReport([
    page(
      ...header.filter(([y]) => y !== 101),
      [101, [97, 'J. M. C H A U'], [288, 'Pessoa Exemplo'], [400, 'beatrizgodinho.pt']],
      [252, [256, 'QUÍMICA CLÍNICA']],
      [346, [24, 'Ureia'], [238, '30'], [318, 'mg/dL'], [395, '17'], [410, '-'], [422, '49']],
    ),
  ]);
  assert.equal(report.lab, 'chau');
  assert.equal(report.patient.name, 'Pessoa Exemplo');
});
