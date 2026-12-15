// Invented material for tests and for the staging seed: a PDF with words at given positions, and an
// Affidea-style report. No real person, value or report is in here, and none may ever be.
export function makePdf(words) {
  const escape = (text) => text.replace(/[\\()]/g, '\\$&');
  const content = words
    .map(({ x, y, text }) => `BT /F1 8 Tf 1 0 0 1 ${x} ${842 - y} Tm (${escape(text)}) Tj ET`)
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = Buffer.byteLength(pdf, 'latin1');
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

/** An invented Affidea-style report. `values` overrides what is printed. */
export function affideaPdf({ date = '02/03/2020', glucose = '90', alt = '30', name = 'Pessoa Exemplo', extra = [] } = {}) {
  const word = (x, y, text) => ({ x, y, text });
  return makePdf([
    word(360, 94, 'geral@affidea.pt'),
    word(274, 158, 'Exmº. Sr.'),
    word(274, 171, name),
    word(48, 199, 'Data de colheita:'), word(117, 199, date),
    word(48, 248, 'Nº Beneficiário:'), word(117, 248, '000000001'),
    word(216, 296, 'Resultado'), word(495, 296, 'Resultados Anteriores'),
    word(18, 400, 'Glicémia'), word(211, 400, glucose), word(289, 400, 'mg/dL'), word(399, 400, '< 110'),
    word(18, 430, 'TGP - Alanina Aminotransferase'), word(211, 430, alt), word(289, 430, 'UI/L'), word(392, 430, '10 - 49'),
    ...extra,
  ]);
}
