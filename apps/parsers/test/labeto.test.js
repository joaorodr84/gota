import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseWithLab } from '../src/engine.js';
import { parseReport } from '../src/index.js';
import labeto from '../src/labs/labeto.js';
import { byId, page } from './helpers.js';

const header = [
  [86, [288, 'Exmº. Sr.']],
  [98, [100, 'L A B E T O'], [288, 'Pessoa Exemplo']],
  [113, [288, 'NºBenef. 000000000']],
  [126, [288, 'NºComp. 1111111']],
  [149, [288, 'Data Colheita'], [332, '02/03/2020 09:00:00']],
  [173, [288, 'Análises pedidas por: Sr.(a) Dr.(a)']],
  [174, [406, 'MEDICO EXEMPLO']],
  [211, [245, 'RESULTADOS'], [331, 'UNIDADES']],
];

const report = () =>
  parseReport([
    page(
      ...header,
      [253, [261, 'HEMATOLOGIA']],
      [312, [42, 'Eritrócitos'], [248, '4,00'], [328, 'x10'], [343, '12'], [349, '/L'], [385, '4,31 -'], [427, '6,40']],
      [335, [42, 'Hematócrito'], [248, '0,45'], [328, 'L/L'], [385, '0,40 -'], [427, '0,52']],
      [419, [42, 'Neutrófilos segmentados'], [248, '3,00'], [277, '50,00 %'], [328, 'x10'], [343, '9'], [346, '/L'], [385, '1,50 -'], [422, '8,00']],
      // The name sits a few points below its value, as in the real layout.
      [588, [238, '90'], [318, 'mg/dL'], [395, '70 -'], [422, '110']],
      [591, [24, 'Glicemia']],
      [601, [238, '5,0'], [318, 'mmol/L'], [390, '3,9 -'], [422, '6,1']],
      [659, [238, '1,00 (A)'], [318, 'mg/dL'], [385, '0,70 -'], [422, '1,30']],
      [662, [24, 'Creatinina']],
      [743, [42, '(A) Análise confirmada na mesma amostra']],
    ),
    page(
      ...header,
      [487, [238, '50'], [318, 'U/L']],
      [490, [24, 'Fosfatase'], [82, 'Alcalina']],
      [509, [243, '13'], [267, '17'], [281, 'Anos(F):'], [347, '226']],
      [527, [272, '>'], [281, '17'], [295, 'anos:'], [324, '45'], [338, '-'], [347, '129']],
    ),
    page(
      ...header,
      [253, [282, 'URINA']],
      [312, [42, 'Glicose'], [238, 'Negativo']],
      [349, [42, 'Densidade'], [238, '1,015']],
      [434, [42, 'Leucócitos'], [248, '<2,5'], [291, '<11,0'], [380, '<'], [390, '6,5 -'], [422, '< 28,6']],
    ),
  ]);

test('reads header data', () => {
  const parsed = report();
  assert.equal(parsed.lab, 'labeto');
  assert.equal(parsed.collectedOn, '2020-03-02');
  assert.equal(parsed.requestedBy, 'MEDICO EXEMPLO');
  assert.equal(parsed.patient.name, 'Pessoa Exemplo');
  assert.deepEqual(parsed.warnings, []);
});

test('converts units and reads a differential count', () => {
  const r = byId(report());
  assert.equal(r.erythrocytes.value, 4);
  assert.equal(r.erythrocytes.flag, 'low');
  assert.equal(r.haematocrit.value, 45);
  assert.deepEqual(r.haematocrit.reference, { low: 40, high: 52 });
  assert.equal(r.neutrophils.value, 3);
  assert.equal(r.neutrophils_pct.value, 50);
});

test('keeps the SI line, drops footnote marks and picks the adult range', () => {
  const r = byId(report());
  assert.equal(r.glucose.alternate.unit, 'mmol/L');
  assert.equal(r.creatinine.value, 1);
  assert.deepEqual(r.alkaline_phosphatase.reference, { low: 45, high: 129 });
});

test('separates urine from blood and reads both sediment limits', () => {
  const r = byId(report());
  assert.equal(r.urine_glucose.value, 'Negativo');
  assert.equal(r.urine_density.value, 1015);
  assert.equal(r.urine_leucocytes.value, 11);
  assert.equal(r.urine_leucocytes.comparator, '<');
  assert.deepEqual(r.urine_leucocytes.reference, { low: null, high: 28.6 });
  assert.deepEqual(r.urine_leucocytes.alternate.reference, { low: null, high: 6.5 });
});

test('a scan that lost its table header is read from the first section', () => {
  const word = (x, y, text) => ({ x, y, text });
  const page = [
    word(260, 250, 'QUÍMICA CLÍNICA'),
    word(40, 280, 'Glicemia'), word(249, 280, '96'), word(325, 280, 'mg/dL'), word(400, 280, '70 - 110'),
  ];
  assert.equal(parseWithLab(labeto, [page]).results.length, 0);
  assert.equal(parseWithLab(labeto, [page], { scanned: true }).results[0].value, 96);
});
