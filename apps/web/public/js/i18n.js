// Every key must exist in both languages; test/i18n.test.js checks it.
export const STRINGS = {
  pt: {
    results: 'Resultados', reports: 'Relatórios', add: 'Adicionar', people: 'Pessoas', settings: 'Definições', account: 'Conta',
    makeDefault: 'Tornar predefinida', defaultPerson: 'Predefinida',
    medication: 'Medicação', tab_prescriptions: 'Receitas', noPeopleYet: 'Adicione primeiro uma pessoa na página Pessoas.',
    addGuide: 'Adicionar uma guia de tratamento', guideHelp: 'Escolha o PDF da «Guia de Tratamento para o Utente». Nada é guardado antes de o confirmar.',
    guideFor: 'Guia de {name}, de {date}', saveGuide: 'Guardar receita', noDoctor: 'Sem médico indicado', prescriptionNumber: 'Número da receita',
    medicine: 'Medicamento', packages: 'Embalagens', validUntil: 'Válida até', noPrescriptions: 'Ainda não há receitas guardadas.',
    confirmDeletePrescription: 'Eliminar a receita de {date}? Não é possível anular.',
    not_a_guide: 'Este PDF não é uma guia de tratamento.', incomplete_guide: 'Falta informação essencial nesta guia. Nada foi guardado.', already_saved: 'Já está guardado.',
    has_warnings: 'Há partes que não foram compreendidas. Confirme antes de guardar.', not_found: 'Não encontrado.',
    theme: 'Tema', themeGota: 'Gota (segue o dispositivo)', themeDark: 'Escuro', themeLight: 'Claro',
    username: 'Utilizador', password: 'Palavra-passe', signIn: 'Entrar', signOut: 'Sair',
    tagline: 'As suas análises, de todos os laboratórios, num só sítio.',
    person: 'Pessoa', name: 'Nome', birthDate: 'Data de nascimento', beneficiary: 'N.º de beneficiário',
    addPerson: 'Adicionar pessoa', save: 'Guardar', saved: 'Guardado', cancel: 'Cancelar', edit: 'Editar',
    delete: 'Eliminar', confirmDeletePerson: 'Eliminar {name} e todos os seus relatórios? Não é possível anular.',
    confirmDeleteReport: 'Eliminar o relatório de {date}? Não é possível anular.',
    noPeople: 'Ainda não há pessoas. Adicione um relatório e a pessoa é criada a partir dele.',
    noResults: 'Ainda não há resultados. Adicione o primeiro relatório em PDF.',
    addReports: 'Adicionar relatórios', dropHere: 'Largue aqui os PDF das análises', chooseFiles: 'Escolher ficheiros',
    labsRead: 'Laboratórios reconhecidos: LABETO, TEST IT Lab, Affidea e J. M. Chau. Outros relatórios podem entrar num ficheiro JSON.',
    printed: 'Como está impresso', imported: 'Importado de JSON', fromScan: 'Lido de uma digitalização',
    importUnchecked: 'O Gota não leu estes valores. Confirme cada um no relatório original antes de guardar.',
    importChecked: 'Confirmei os valores no relatório original',
    importWarnings: 'Há valores que se contradizem. Confirme-os no original.',
    importSaved: 'Relatórios guardados: {saved}. Já existentes: {skipped}.',
    earlierValues: 'Valores anteriores impressos num relatório posterior', earlierSaved: 'Valores anteriores guardados: {count}.',
    bad_import: 'O ficheiro não segue o formato. Nada foi guardado.', bad_json: 'O ficheiro não é JSON válido.',
    already_imported: 'Este relatório já foi importado de JSON. Elimine-o primeiro para carregar o PDF.',
    reading: 'A ler…', found: '{count} resultados, colheita de {date}', newPerson: 'Nova pessoa: {name}',
    choosePerson: 'Escolher pessoa', alreadySaved: 'Este ficheiro já está guardado para esta pessoa.',
    hasWarnings: 'Há linhas que não foram compreendidas. Confirme no PDF antes de guardar.',
    saveAnyway: 'Guardar mesmo assim', saveReport: 'Guardar relatório', check: 'Ver o que foi lido',
    saveReports: 'Guardar {count} relatórios', unknownPatient: 'Nome não encontrado',
    show: 'Mostrar', latestAll: 'O mais recente de cada análise', viewReport: 'Ver resultados',
    compareWith: 'Comparar com o relatório', nothing: 'Nenhum', notInReport: 'Não está neste relatório', ownLimits: 'Os valores de cada relatório', labLimits: 'Valores de {lab}',
    change: 'Diferença', change_same: 'Igual', change_different: 'Diferente', change_units: 'Unidades diferentes',
    change_bound: 'Valor não exato', crossed_high: 'agora acima', crossed_low: 'agora abaixo', crossed_back: 'de volta ao intervalo',
    limitsDiffer: 'Referência diferente',
    onlyCrossed: 'Só o que cruzou um limite', nothingCrossed: 'Nenhuma análise cruzou um limite.', onlyInOne: 'Só num dos relatórios ({count})',
    tally: 'Agora fora do intervalo: {out} · De volta ao intervalo: {back} · Sem cruzar limites: {none}',
    onlyOut: 'Só fora do intervalo', testName: 'Análise', latest: 'Último', position: 'Entre os postes',
    trend: 'Evolução', date: 'Data', lab: 'Laboratório', value: 'Resultado', limits: 'Valores de referência',
    above: 'acima', below: 'abaixo', fallback: 'do próprio relatório', allInRange: 'Nada fora do intervalo.',
    summary: '{count} relatórios, de {from} a {to}', summaryOne: '1 relatório, de {from}',
    limitsForTest: 'Valores de referência desta análise', followPage: 'O mesmo que a página',
    otherUnit: 'Alguns resultados usam outra unidade e não estão no gráfico.',
    doctor: 'Pedido por', file: 'Ficheiro', download: 'Descarregar', exportData: 'Exportar dados (JSON)',
    changePassword: 'Alterar palavra-passe', currentPassword: 'Palavra-passe atual', newPassword: 'Nova palavra-passe',
    language: 'Idioma',
    groupCount: 'Hemograma', groupKidney: 'Açúcar e rins', groupLipids: 'Gorduras', groupLiver: 'Fígado',
    groupSalts: 'Ionograma', groupUrine: 'Urina', groupClotting: 'Sedimentação e coagulação', groupOther: 'Outras análises',
    wrong_login: 'Utilizador ou palavra-passe errados.', too_many_attempts: 'Demasiadas tentativas. Espere 15 minutos.',
    unknown_lab: 'Este laboratório não é reconhecido.', not_a_pdf: 'O ficheiro não é um PDF.',
    unreadable_pdf: 'Não foi possível ler este PDF.', too_large: 'O ficheiro tem mais de 10 MB.',
    no_date: 'Não foi encontrada a data da colheita.', name_required: 'Indique o nome.', bad_date: 'A data não é válida.',
    password_too_short: 'Use pelo menos 10 caracteres.', wrong_password: 'A palavra-passe atual está errada.',
    server_error: 'O servidor não conseguiu concluir o pedido. Tente de novo.',
  },
  en: {
    results: 'Results', reports: 'Reports', add: 'Add', people: 'People', settings: 'Settings', account: 'Account',
    makeDefault: 'Make default', defaultPerson: 'Default',
    medication: 'Medication', tab_prescriptions: 'Prescriptions', noPeopleYet: 'Add a person first, on the People page.',
    addGuide: 'Add a prescription guide', guideHelp: 'Choose the PDF of the "Guia de Tratamento para o Utente". Nothing is saved until you confirm it.',
    guideFor: 'Guide for {name}, of {date}', saveGuide: 'Save prescription', noDoctor: 'No doctor given', prescriptionNumber: 'Prescription number',
    medicine: 'Medicine', packages: 'Packages', validUntil: 'Valid until', noPrescriptions: 'No prescriptions saved yet.',
    confirmDeletePrescription: 'Delete the prescription of {date}? This cannot be undone.',
    not_a_guide: 'This PDF is not a prescription guide.', incomplete_guide: 'Essential information is missing from this guide. Nothing was saved.', already_saved: 'Already saved.',
    has_warnings: 'Some parts were not understood. Check before saving.', not_found: 'Not found.',
    theme: 'Theme', themeGota: 'Gota (follows the device)', themeDark: 'Dark', themeLight: 'Light',
    username: 'User name', password: 'Password', signIn: 'Sign in', signOut: 'Sign out',
    tagline: 'Your blood tests, from every lab, in one place.',
    person: 'Person', name: 'Name', birthDate: 'Date of birth', beneficiary: 'Beneficiary number',
    addPerson: 'Add person', save: 'Save', saved: 'Saved', cancel: 'Cancel', edit: 'Edit',
    delete: 'Delete', confirmDeletePerson: 'Delete {name} and all their reports? This cannot be undone.',
    confirmDeleteReport: 'Delete the report of {date}? This cannot be undone.',
    noPeople: 'No people yet. Add a report and the person is created from it.',
    noResults: 'No results yet. Add the first PDF report.',
    addReports: 'Add reports', dropHere: 'Drop your blood test PDFs here', chooseFiles: 'Choose files',
    labsRead: 'Labs recognised: LABETO, TEST IT Lab, Affidea and J. M. Chau. Other reports can come in a JSON file.',
    printed: 'As printed', imported: 'Imported from JSON', fromScan: 'Read from a scan',
    importUnchecked: 'Gota did not read these values. Check each one against the original report before saving.',
    importChecked: 'I checked the values against the original report',
    importWarnings: 'Some values contradict each other. Check them in the original.',
    importSaved: 'Reports saved: {saved}. Already there: {skipped}.',
    earlierValues: 'Earlier values printed by a later report', earlierSaved: 'Earlier values saved: {count}.',
    bad_import: 'The file does not follow the format. Nothing was saved.', bad_json: 'The file is not valid JSON.',
    already_imported: 'This report was imported from JSON. Delete it first to upload the PDF.',
    reading: 'Reading…', found: '{count} results, sample taken {date}', newPerson: 'New person: {name}',
    choosePerson: 'Choose a person', alreadySaved: 'This file is already saved for this person.',
    hasWarnings: 'Some lines were not understood. Check the PDF before saving.',
    saveAnyway: 'Save anyway', saveReport: 'Save report', check: 'See what was read',
    saveReports: 'Save {count} reports', unknownPatient: 'Name not found',
    show: 'Show', latestAll: 'Latest of every test', viewReport: 'See results',
    compareWith: 'Compare with report', nothing: 'None', notInReport: 'Not in this report', ownLimits: 'Each report’s own limits', labLimits: '{lab} limits',
    change: 'Change', change_same: 'Same', change_different: 'Different', change_units: 'Different units',
    change_bound: 'Not an exact value', crossed_high: 'now above', crossed_low: 'now below', crossed_back: 'back in range',
    limitsDiffer: 'Limits differ',
    onlyCrossed: 'Only crossed a limit', nothingCrossed: 'No test crossed a limit.', onlyInOne: 'Only in one report ({count})',
    tally: 'Now out of range: {out} · Back in range: {back} · Crossed no limit: {none}',
    onlyOut: 'Only out of range', testName: 'Test', latest: 'Latest', position: 'Between the posts',
    trend: 'Trend', date: 'Date', lab: 'Lab', value: 'Result', limits: 'Reference limits',
    above: 'above', below: 'below', fallback: 'from the report itself', allInRange: 'Nothing out of range.',
    summary: '{count} reports, {from} to {to}', summaryOne: '1 report, {from}',
    limitsForTest: 'Reference limits for this test', followPage: 'Same as the page',
    otherUnit: 'Some results use another unit and are not in the chart.',
    doctor: 'Requested by', file: 'File', download: 'Download', exportData: 'Export data (JSON)',
    changePassword: 'Change password', currentPassword: 'Current password', newPassword: 'New password',
    language: 'Language',
    groupCount: 'Blood count', groupKidney: 'Sugar and kidneys', groupLipids: 'Lipids', groupLiver: 'Liver',
    groupSalts: 'Electrolytes', groupUrine: 'Urine', groupClotting: 'Sedimentation and clotting', groupOther: 'Other tests',
    wrong_login: 'Wrong user name or password.', too_many_attempts: 'Too many attempts. Wait 15 minutes.',
    unknown_lab: 'This lab is not recognised.', not_a_pdf: 'The file is not a PDF.',
    unreadable_pdf: 'This PDF could not be read.', too_large: 'The file is larger than 10 MB.',
    no_date: 'No sample date was found.', name_required: 'Enter the name.', bad_date: 'The date is not valid.',
    password_too_short: 'Use at least 10 characters.', wrong_password: 'The current password is wrong.',
    server_error: 'The server could not finish that. Try again.',
  },
};

const stored = () => {
  try {
    return localStorage.getItem('gota.language');
  } catch {
    return null;
  }
};
export let language = stored() ?? (globalThis.navigator?.language?.startsWith('pt') ? 'pt' : 'en');

export function setLanguage(next) {
  language = next;
  try {
    localStorage.setItem('gota.language', next);
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
}

export const t = (key, values = {}) =>
  (STRINGS[language][key] ?? STRINGS[language].server_error).replace(/\{(\w+)\}/g, (_, k) => values[k]);

const locale = () => (language === 'pt' ? 'pt-PT' : 'en-GB');
// '2-digit' so that every day has two digits (07, not 7), as the month already does.
export const formatDate = (iso, month = 'short') =>
  new Intl.DateTimeFormat(locale(), { day: '2-digit', month, year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
export const formatNumber = (n) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 3, useGrouping: false }).format(n);
