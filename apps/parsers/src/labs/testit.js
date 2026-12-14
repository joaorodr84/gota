// TEST IT Lab.
import { toIsoDate } from '../text.js';

export default {
  id: 'testit',
  name: 'TEST IT Lab',
  detect: (text) => /test-it-lab|TEST IT Lab/i.test(text),
  columns: { name: [0, 200], result: [225, 315], unit: [315, 400], reference: [400, 500] },
  tableHeader: /^Resultado$/,
  footerY: 760,
  // Differential counts print "%" as their only unit; the count is per µL.
  differentialUnit: '10^3/uL',
  sections: [
    { pattern: /^(HEMATOLOGIA|QUÍMICA CLÍNICA)$/, specimen: 'blood' },
    { pattern: /^Urina Tipo II$/, specimen: 'urine' },
  ],
  notes: [/^Observações:/],
  referenceLines: [{ pattern: /^Desejável:/, test: 'cholesterol_total' }],
  riskAbove: /Risco Elevado/,
  ignore: [],
  report(text) {
    return {
      collectedOn: toIsoDate(/Data de colheita:\s*([\d/]+)/.exec(text)?.[1]),
      reportNumber: /\*(F\d+)\*/.exec(text)?.[1] ?? null,
      requestedBy: /Requisitado por:\s*([^\n]+)/.exec(text)?.[1] ?? null,
      patient: {
        name: /Nome:\s*([^\n]+)/.exec(text)?.[1] ?? null,
        birthDate: toIsoDate(/Data Nascimento:\s*([\d-]+)/.exec(text)?.[1]),
        beneficiaryNumber: /Nº Beneficiário:\s*(\d+)/.exec(text)?.[1] ?? null,
      },
    };
  },
  tests: [
    ['Eritrócitos', 'erythrocytes'], ['Hemoglobina', 'haemoglobin'], ['Hematócrito', 'haematocrit'],
    ['Vol. Glob. Médio', 'mcv'], ['Hem. Glob. Média', 'mch'], ['Conc. Hem. Glob. Média', 'mchc'],
    ['Ampl. Distrib. Eritr.', 'rdw'], ['Leucócitos', 'leucocytes'], ['Neutrófilos', 'neutrophils'],
    ['Linfócitos', 'lymphocytes'], ['Monócitos', 'monocytes'], ['Eosinófilos', 'eosinophils'],
    ['Basófilos', 'basophils'], ['Plaquetas', 'platelets'], ['MPV', 'mpv'],
    ['Glicose', 'glucose'], ['Ureia', 'urea'], ['Creatinina', 'creatinine'],
    ['Ácido Úrico', 'uric_acid'], ['AST/TGO', 'ast'], ['ALT/TGP', 'alt'], ['ALT /TGP', 'alt'],
    ['Gama-GT', 'ggt'], ['Fosfatase Alcalina', 'alkaline_phosphatase'],
    ['Bilirrubina Total', 'bilirubin_total'], ['Bilirrubina Directa', 'bilirubin_direct'],
    ['Colesterol Total', 'cholesterol_total'], ['Colesterol HDL', 'cholesterol_hdl'],
    ['Índice Aterogénico', 'atherogenic_index'], ['Triglicéridos', 'triglycerides'],
    ['Sódio', 'sodium'], ['Potássio', 'potassium'], ['Cloretos', 'chloride'],
    ['Cor', 'urine_colour'], ['Aspecto', 'urine_appearance'], ['pH', 'urine_ph'],
    ['Densidade', 'urine_density'], ['Nitritos', 'urine_nitrites'], ['Proteínas', 'urine_proteins'],
    ['Glucose', 'urine_glucose'], ['Corpos cetónicos', 'urine_ketones'],
    ['Urobilinogénio', 'urine_urobilinogen'], ['Bilirrubina', 'urine_bilirubin'],
    ['Hemoglobina', 'urine_haemoglobin'], ['Células Epiteliais', 'urine_epithelial_cells'],
    ['Leucócitos', 'urine_leucocytes'],
  ],
};
