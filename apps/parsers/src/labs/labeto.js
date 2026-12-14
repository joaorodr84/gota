// LABETO / Beatriz Godinho.
import { toIsoDate } from '../text.js';

export default {
  id: 'labeto',
  name: 'LABETO — Beatriz Godinho',
  detect: (text) => /beatrizgodinho|L A B E T O/i.test(text),
  // Horizontal limits of each column, in PDF points from the left edge.
  columns: { name: [0, 200], result: [230, 315], unit: [315, 375], reference: [375, 480] },
  tableHeader: /^RESULTADOS$/,
  footerY: 760,
  // Each value is followed by a line with the same result in SI units.
  secondUnitLines: true,
  dualUnits: { specimen: 'urine', tests: ['urine_leucocytes', 'urine_erythrocytes', 'urine_epithelial_cells'] },
  sections: [
    { pattern: /^(HEMATOLOGIA|QUÍMICA CLÍNICA)$/, specimen: 'blood' },
    { pattern: /^URINA$/, specimen: 'urine' },
  ],
  notes: [/^Observações:/],
  // Alkaline phosphatase prints a range per age group; this picks the adult one.
  referenceLines: [{ pattern: /> 17 anos:/, test: 'alkaline_phosphatase' }],
  ignore: [
    /^Hemograma com /, // a description of the test, not a result
    /Anos(\([FM]\))?:/, // the other age groups
    /^Para pessoas|Objetivo terapêutico/,
    /n\.º\/campo/,
    /^Contagem Elementos/,
  ],
  report(text, firstPage) {
    // The doctor's name sits beside its label, a point or two off its line.
    const label = firstPage.find((w) => w.text.startsWith('Análises pedidas por'));
    const doctor = firstPage.find((w) => label && w.x > label.x + 80 && Math.abs(w.y - label.y) <= 6);
    return {
      collectedOn: toIsoDate(/Data Colheita\s+([\d/]+)/.exec(text)?.[1]),
      reportNumber: /NºComp\.\s*(\d+)/.exec(text)?.[1] ?? null,
      requestedBy: doctor?.text ?? null,
      patient: {
        name: /Exmº\. Sr\.\s*\n(?:[^\n]*?L A B E T O\s+)?([^\n]+)/.exec(text)?.[1] ?? null,
        birthDate: null,
        beneficiaryNumber: /NºBenef\.\s*(\d+)/.exec(text)?.[1] ?? null,
      },
    };
  },
  tests: [
    ['Eritrócitos', 'erythrocytes'], ['Hemoglobina', 'haemoglobin'], ['Hematócrito', 'haematocrit'],
    ['Vol.Glob.Médio', 'mcv'], ['Hg.Glob.Média', 'mch'], ['C.Hg.Glob.Média', 'mchc'], ['RDW', 'rdw'],
    ['Leucócitos', 'leucocytes'], ['Neutrófilos segmentados', 'neutrophils'],
    ['Eosinófilos', 'eosinophils'], ['Basófilos', 'basophils'], ['Linfócitos', 'lymphocytes'],
    ['Monócitos', 'monocytes'], ['Plaquetas', 'platelets'], ['M.P.V', 'mpv'], ['P.D.W', 'pdw'],
    ['Glicemia', 'glucose'], ['Ureia', 'urea'], ['Creatinina', 'creatinine'],
    ['Ácido Úrico', 'uric_acid'], ['Colesterol Total', 'cholesterol_total'],
    ['Colesterol-HDL', 'cholesterol_hdl'], ['Índice Aterogénico', 'atherogenic_index'],
    ['Triglicéridos', 'triglycerides'], ['Transaminase-GOT', 'ast'], ['Transaminase-GPT', 'alt'],
    ['Gama-GT', 'ggt'], ['Fosfatase Alcalina', 'alkaline_phosphatase'], ['Sódio', 'sodium'],
    ['Potássio', 'potassium'], ['Cloretos', 'chloride'],
    ['Cor', 'urine_colour'], ['Glicose', 'urine_glucose'], ['Ácidos Biliares', 'urine_bile_acids'],
    ['Acetona', 'urine_ketones'], ['Densidade', 'urine_density'], ['pH', 'urine_ph'],
    ['Proteínas', 'urine_proteins'], ['Urobilinogénio', 'urine_urobilinogen'],
    ['Nitritos', 'urine_nitrites'], ['Leucócitos', 'urine_leucocytes'],
    ['Eritrócitos', 'urine_erythrocytes'], ['Células descamação', 'urine_epithelial_cells'],
  ],
};
