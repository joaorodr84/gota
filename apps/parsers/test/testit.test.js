import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReport } from '../src/index.js';
import { byId, page } from './helpers.js';

const top = [
  [111, [25, 'Nome:'], [52, 'Pessoa Exemplo']],
  [128, [26, 'Data Nascimento:'], [92, '01-02-1990 (30A)']],
  [209, [25, 'Data de colheita:'], [89, '02/03/2020']],
  [253, [26, 'Análise'], [234, 'Resultado'], [502, 'Resultado Anterior']],
  [780, [26, 'TEST IT Lab Lda.']],
];
const parse = (...rows) => parseReport([page(...top, ...rows)]);

test('reads counts, percentages and both ranges', () => {
  const parsed = parse([450, [26, 'Neutrófilos'], [239, '3,0'], [255, '50,0'], [324, '%'], [415, '1,7-7,0 53,0-79,0']]);
  const r = byId(parsed);
  assert.equal(parsed.patient.birthDate, '1990-02-01');
  assert.deepEqual(r.neutrophils.reference, { low: 1.7, high: 7 });
  assert.equal(r.neutrophils_pct.flag, 'low');
  assert.deepEqual(parsed.warnings, []);
});

test('does not read the previous result column', () => {
  const r = byId(parse(
    [318, [515, '01/01/2019']],
    [330, [26, 'AST/TGO'], [236, '20'], [324, 'U/L'], [436, '< 35'], [513, '99']],
  ));
  assert.equal(r.ast.value, 20);
});

test('takes the cholesterol limit from the note under it', () => {
  const r = byId(parse(
    [343, [25, 'Colesterol Total'], [235, '210'], [324, 'mg/dL']],
    [396, [324, 'Desejável: < 200']],
  ));
  assert.equal(r.cholesterol_total.flag, 'high');
});

test('treats "Risco Elevado > 5,0" as an upper limit', () => {
  const r = byId(parse(
    [464, [235, '6,0'], [411, 'Risco Elevado > 5,0']],
    [467, [25, 'Índice Aterogénico']],
  ));
  assert.equal(r.atherogenic_index.flag, 'high');
});

test('gives urine density no unit', () => {
  const r = byId(parse(
    [330, [26, 'Urina Tipo II']],
    [360, [37, 'Densidade'], [236, '1015'], [327, 'spec grav']],
  ));
  assert.equal(r.urine_density.unit, null);
});

test('reports what it cannot read instead of skipping it', () => {
  const parsed = parse(
    [300, [26, 'Teste Novo'], [236, '12'], [324, 'mg/dL']],
    [330, [26, 'Ureia'], [236, '30'], [324, 'g/L']],
    [360, [26, 'Creatinina']],
  );
  assert.equal(parsed.warnings.length, 3);
});
