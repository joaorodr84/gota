// LABETO / Beatriz Godinho. Three layouts of the same table are read: 2021, 2023-2024
// (adds a history column) and 2025 on (new headings and test names). The history
// column is never read: it lies right of the reference column.
import { toIsoDate } from '../text.js';

export const template = {
  // Horizontal limits of each column, in PDF points from the left edge.
  columns: { name: [0, 200], result: [230, 315], unit: [315, 375], reference: [375, 460] },
  tableHeader: /^RESULTADOS$/i,
  footerY: 760,
  // A name can sit 6 points below its value; printed lines are at least 9 apart.
  lineTolerance: 6,
  // Each value is followed by a line with the same result in SI units.
  secondUnitLines: true,
  lostExponent: true,
  blankUnits: ['-', 'INR', '{Spec grav}'],
  dualUnits: { specimen: 'urine', tests: ['urine_leucocytes', 'urine_erythrocytes', 'urine_epithelial_cells'] },
  // A heading may be followed by the dates of the history column.
  sections: [
    { pattern: /^(HEMATOLOGIA|QUÍMICA CLÍNICA|IMUNOLOGIA|MARCADORES IMUNOLÓGICOS|FUNÇÃO TIROIDEIA)( \d{2}\/.*)?$/i, specimen: 'blood' },
    { pattern: /^(URINA|MICROBIOLOGIA)( \d{2}\/.*)?$/i, specimen: 'urine' },
  ],
  repeatedSection: /^MICROBIOLOGIA/i,
  resultHeadings: [[/^Proteína C Reactiva/i, 'crp'], [/^PSA Total/i, 'psa_total'], [/\(APTT\)/, 'aptt']],
  notes: [/^Observações:/, /^\([A-Z]\) /, /^Valores de referência alterados/],
  // Alkaline phosphatase and Gama-GT print a range per age group; this picks the adult one.
  referenceLines: [{ pattern: />\s*1[79] anos\s*:/i }],
  ignore: [
    /^(Hemograma|Eritrograma|Leucograma)( |$)/, // headings and descriptions
    /^Hemoglobina Glicada/,
    /1ª ?Colheita/,
    /Anos(\([FM]\))?\s*:/, // the other age groups
    /^Para pessoas|Objetivo terapêutico|Risco|Diabetes|factor protector|contra doença/,
    /^Cálculo eq\./,
    /^INR -|terapêutica anticoagulante|Zona Terapêutica|^Acidentes/,
    /n\.º\/campo/,
    /^(Contagem Elementos|Urocultura)/,
    /Provável contaminação|Exame duvidoso|Infeção provável/,
  ],
  report(text, firstPage) {
    // The header is read by position: the name is under "Exmº.", the sample date
    // beside "Data Colheita", sometimes a few points above it.
    const find = (start) => firstPage.find((w) => w.text.startsWith(start));
    const greeting = find('Exmº');
    const name = firstPage
      .filter((w) => greeting && Math.abs(w.x - greeting.x) <= 3 && w.y > greeting.y + 3)
      .sort((a, b) => a.y - b.y)[0];
    const dateLabel = find('Data Colheita');
    const date = firstPage
      .filter((w) => dateLabel && /^\d{2}\/\d{2}\/\d{4}/.test(w.text) && Math.abs(w.y - dateLabel.y) <= 7)
      .sort((a, b) => a.y - b.y)[0];
    // The doctor's name sits beside its label, a point or two off its line. "*...*" is a barcode.
    const label = find('Análises pedidas por');
    const doctor = firstPage.find(
      (w) => label && w.x > label.x + 80 && Math.abs(w.y - label.y) <= 6 && !w.text.startsWith('*'),
    );
    return {
      collectedOn: toIsoDate(date?.text),
      reportNumber: /NºComp\.\s*(\d+)/.exec(text)?.[1] ?? null,
      requestedBy: doctor?.text ?? null,
      patient: {
        name: name?.text ?? null,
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
    // Names used from 2025 on.
    ['V.G.M', 'mcv'], ['H.G.M', 'mch'], ['C.H.G.M', 'mchc'], ['R.D.W', 'rdw'], ['Neutrófilos', 'neutrophils'],
    ['Colesterol-LDL', 'cholesterol_ldl'], ['HbA1c (NGSP/DCCT)', 'hba1c'], ['HbA1c (IFCC)', 'hba1c_ifcc'],
    ['Glicose média estimada', 'glucose_average'], ['Taxa de Filtração Glomerular', 'egfr'],
    ['Bilirrubina Total', 'bilirubin_total'], ['Bilirrubina Direta', 'bilirubin_direct'],
    ['Desidrogenase Láctica', 'ldh'], ['1ª hora', 'esr'], ['Tempo de protrombina', 'prothrombin_time'],
    ['Percentagem', 'prothrombin_pct'], ['I.N.R', 'inr'], ['Ácido Fólico', 'folate'],
    ['Vitamina B12', 'vitamin_b12'], ['FT4', 'ft4'], ['TSH', 'tsh'],
    ['Cor', 'urine_colour'], ['Glicose', 'urine_glucose'], ['Ácidos Biliares', 'urine_bile_acids'],
    ['Acetona', 'urine_ketones'], ['Densidade', 'urine_density'], ['pH', 'urine_ph'],
    ['Proteínas', 'urine_proteins'], ['Urobilinogénio', 'urine_urobilinogen'],
    ['Nitritos', 'urine_nitrites'], ['Leucócitos', 'urine_leucocytes'],
    ['Eritrócitos', 'urine_erythrocytes'], ['Células descamação', 'urine_epithelial_cells'],
    ['Bilirrubina', 'urine_bilirubin'], ['Exame Cultural', 'urine_culture'], ['Colónias por mL', 'urine_colonies'],
  ],
};

export default {
  ...template,
  id: 'labeto',
  name: 'LABETO — Beatriz Godinho',
  // Chau's reports carry the same web address in the footer.
  detect: (text) => /beatrizgodinho|L A B E T O|\bLABETO\b/i.test(text) && !/C H A U/.test(text),
};
