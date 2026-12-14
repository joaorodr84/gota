// Affidea.
import { toIsoDate } from '../text.js';

export default {
  id: 'affidea',
  name: 'Affidea',
  detect: (text) => /affidea/i.test(text),
  // The column from 465 on repeats the previous report's results and is not read.
  columns: { name: [0, 195], result: [195, 285], unit: [285, 370], reference: [370, 465] },
  tableHeader: /^Resultado$/,
  footerY: 790,
  sections: [{ pattern: /HEMATOLOGIA$|QUÍMICA CLÍNICA$/, specimen: 'blood' }],
  notes: [/^Observações:/],
  ignore: [],
  report(text) {
    return {
      collectedOn: toIsoDate(/Data de colheita:\s*([\d/]+)/.exec(text)?.[1]),
      reportNumber: /Nº Inscrição:\s*(\d+)/.exec(text)?.[1] ?? null,
      requestedBy: /Requisitado por:\s*([^\n]+)/.exec(text)?.[1] ?? null,
      patient: {
        name: /Exmº\. Sr\.\s+(?!\[)([^\n]*?)(?:\s+Pág\.[^\n]*)?\n/.exec(text)?.[1] || null,
        birthDate: null,
        beneficiaryNumber: /Nº Beneficiário:\s*(\d+)/.exec(text)?.[1] ?? null,
      },
    };
  },
  tests: [
    ['Eritrócitos', 'erythrocytes'], ['Hemoglobina', 'haemoglobin'], ['Hematócrito', 'haematocrit'],
    ['V.G.M', 'mcv'], ['H.G.M', 'mch'], ['C.H.G.M', 'mchc'], ['RDW', 'rdw'],
    ['Leucócitos', 'leucocytes'], ['Neutrófilos', 'neutrophils'], ['Eosinófilos', 'eosinophils'],
    ['Basófilos', 'basophils'], ['Linfócitos', 'lymphocytes'], ['Monócitos', 'monocytes'],
    ['Plaquetas', 'platelets'], ['Glicémia', 'glucose'], ['Creatinina', 'creatinine'],
    ['Ácido Úrico', 'uric_acid'], ['Colesterol Total', 'cholesterol_total'],
    ['Colesterol HDL', 'cholesterol_hdl'], ['Indice Aterogénico', 'atherogenic_index'],
    ['Triglicéridos', 'triglycerides'], ['Sódio', 'sodium'], ['Potássio', 'potassium'],
    ['Cloretos', 'chloride'], ['TGO', 'ast'], ['TGP', 'alt'], ['Gama-Glutamiltransferase', 'ggt'],
    ['Fosfatase Alcalina', 'alkaline_phosphatase'],
  ],
};
