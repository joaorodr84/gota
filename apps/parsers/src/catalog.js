// One ID per measurement, shared by every lab, so a history is one line.
// `unit` is the unit results are stored in. To add a test: add a line here, then
// add the lab's printed name to that lab's `tests` list.

const blood = (id, pt, en, unit = null) => [id, { pt, en, unit, specimen: 'blood' }];
const urine = (id, pt, en, unit = null) => [id, { pt, en, unit, specimen: 'urine' }];

export const CATALOG = Object.fromEntries([
  blood('erythrocytes', 'Eritrócitos', 'Red blood cells', '10^12/L'),
  blood('haemoglobin', 'Hemoglobina', 'Haemoglobin', 'g/dL'),
  blood('haematocrit', 'Hematócrito', 'Haematocrit', '%'),
  blood('mcv', 'VGM', 'Mean cell volume', 'fL'),
  blood('mch', 'HGM', 'Mean cell haemoglobin', 'pg'),
  blood('mchc', 'CHGM', 'Mean cell haemoglobin concentration', 'g/dL'),
  blood('rdw', 'RDW', 'Red cell distribution width', '%'),
  blood('leucocytes', 'Leucócitos', 'White blood cells', '10^9/L'),
  blood('neutrophils', 'Neutrófilos', 'Neutrophils', '10^9/L'),
  blood('neutrophils_pct', 'Neutrófilos %', 'Neutrophils %', '%'),
  blood('eosinophils', 'Eosinófilos', 'Eosinophils', '10^9/L'),
  blood('eosinophils_pct', 'Eosinófilos %', 'Eosinophils %', '%'),
  blood('basophils', 'Basófilos', 'Basophils', '10^9/L'),
  blood('basophils_pct', 'Basófilos %', 'Basophils %', '%'),
  blood('lymphocytes', 'Linfócitos', 'Lymphocytes', '10^9/L'),
  blood('lymphocytes_pct', 'Linfócitos %', 'Lymphocytes %', '%'),
  blood('monocytes', 'Monócitos', 'Monocytes', '10^9/L'),
  blood('monocytes_pct', 'Monócitos %', 'Monocytes %', '%'),
  blood('platelets', 'Plaquetas', 'Platelets', '10^9/L'),
  blood('mpv', 'MPV', 'Mean platelet volume', 'fL'),
  blood('pdw', 'PDW', 'Platelet distribution width', 'fL'),
  blood('glucose', 'Glicose', 'Glucose', 'mg/dL'),
  blood('urea', 'Ureia', 'Urea', 'mg/dL'),
  blood('creatinine', 'Creatinina', 'Creatinine', 'mg/dL'),
  blood('uric_acid', 'Ácido úrico', 'Uric acid', 'mg/dL'),
  blood('cholesterol_total', 'Colesterol total', 'Total cholesterol', 'mg/dL'),
  blood('cholesterol_hdl', 'Colesterol HDL', 'HDL cholesterol', 'mg/dL'),
  blood('atherogenic_index', 'Índice aterogénico', 'Atherogenic index'),
  blood('triglycerides', 'Triglicéridos', 'Triglycerides', 'mg/dL'),
  blood('ast', 'AST/TGO', 'AST', 'U/L'),
  blood('alt', 'ALT/TGP', 'ALT', 'U/L'),
  blood('ggt', 'Gama-GT', 'GGT', 'U/L'),
  blood('alkaline_phosphatase', 'Fosfatase alcalina', 'Alkaline phosphatase', 'U/L'),
  blood('bilirubin_total', 'Bilirrubina total', 'Total bilirubin', 'mg/dL'),
  blood('bilirubin_direct', 'Bilirrubina direta', 'Direct bilirubin', 'mg/dL'),
  blood('sodium', 'Sódio', 'Sodium', 'mmol/L'),
  blood('potassium', 'Potássio', 'Potassium', 'mmol/L'),
  blood('chloride', 'Cloretos', 'Chloride', 'mmol/L'),
  urine('urine_colour', 'Cor', 'Colour'),
  urine('urine_appearance', 'Aspeto', 'Appearance'),
  urine('urine_ph', 'pH', 'pH'),
  urine('urine_density', 'Densidade', 'Specific gravity'),
  urine('urine_glucose', 'Glicose', 'Glucose'),
  urine('urine_bile_acids', 'Ácidos biliares', 'Bile acids'),
  urine('urine_ketones', 'Corpos cetónicos', 'Ketones'),
  urine('urine_proteins', 'Proteínas', 'Proteins'),
  urine('urine_urobilinogen', 'Urobilinogénio', 'Urobilinogen', 'mg/dL'),
  urine('urine_nitrites', 'Nitritos', 'Nitrites'),
  urine('urine_bilirubin', 'Bilirrubina', 'Bilirubin'),
  urine('urine_haemoglobin', 'Hemoglobina', 'Haemoglobin'),
  urine('urine_leucocytes', 'Leucócitos', 'White blood cells'),
  urine('urine_erythrocytes', 'Eritrócitos', 'Red blood cells'),
  urine('urine_epithelial_cells', 'Células epiteliais', 'Epithelial cells'),
]);

// Printed unit -> [stored unit, factor]. A unit missing here raises a warning
// instead of being guessed. Labs write the same count unit in different ways.
const UNITS = {
  'x1012/L': ['10^12/L', 1], 'x10^12/L': ['10^12/L', 1], '10^6/uL': ['10^12/L', 1],
  'x109/L': ['10^9/L', 1], 'x10^9/L': ['10^9/L', 1], '10^3/uL': ['10^9/L', 1],
  'L/L': ['%', 100], '%': ['%', 1],
  'g/dL': ['g/dL', 1], 'fL': ['fL', 1], 'pg': ['pg', 1], 'mg/dL': ['mg/dL', 1],
  'U/L': ['U/L', 1], 'UI/L': ['U/L', 1],
  'mmol/L': ['mmol/L', 1], 'mmol/l': ['mmol/L', 1],
};

export const convertUnit = (printed) => UNITS[printed] ?? null;
