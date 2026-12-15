// The medication table as a PDF, written by hand: A4 landscape, the built-in Helvetica, so
// nothing is embedded and no library is needed. Layout in docs/medication.md.
import { dose, ptDate, SLOTS, title } from './meds.js';

const PAGE = { width: 842, height: 595, margin: 36 };
const HEADINGS = ['Nome', 'Pequeno-almoço', 'Almoço', 'Lanche', 'Jantar', 'Deitar', 'Obs.'];
const WIDTHS = [218, 100, 58, 58, 58, 58, 220];
const PADDING = 3;

// Helvetica's widths, in thousandths of the font size, for the characters 32 to 126.
const ASCII = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  334, 260, 334, 584,
];
// An accented letter is as wide as its plain one. Bold runs about 7% wider.
const widthOf = (text, size, bold) =>
  [...text.normalize('NFD').replace(/\p{M}/gu, '')]
    .reduce((sum, c) => sum + (ASCII[c.charCodeAt(0) - 32] ?? 556), 0) * (size / 1000) * (bold ? 1.07 : 1);

/** Splits into lines that fit, breaking a word only when it is wider than the cell. */
export function wrap(text, width, size, bold = false) {
  const lines = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (widthOf(joined, size, bold) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    while (widthOf(word, size, bold) > width && word.length > 1) {
      let end = word.length - 1;
      while (end > 1 && widthOf(word.slice(0, end), size, bold) > width) end -= 1;
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

const BY_KIND = { weekly: 'semanal', monthly: 'mensal' };

/** One row per medicine in use: what goes in each column. `span` covers the five times of day. */
export function tableRows(medicines) {
  return medicines
    .filter((m) => m.inUse)
    .sort((a, b) => title(a).localeCompare(title(b), 'pt'))
    .map((m) => {
      const s = m.schedule;
      const row = { name: title(m), brand: m.brand ? `(${m.brand})` : '', notes: m.notes, slots: null, span: null };
      if (s.kind === 'daily') row.slots = SLOTS.map((slot) => (s[slot] > 0 ? dose(s[slot]) : ''));
      else if (s.kind === 'needed') {
        row.slots = SLOTS.map(() => '');
        row.notes = [s.amount > 0 ? `+ ${dose(s.amount)} (em S.O.S.)` : 'em S.O.S.', m.notes].filter(Boolean).join('. ');
      } else row.span = `${dose(s.amount)} (${BY_KIND[s.kind]})`;
      return row;
    });
}

/** The newest day any listed medicine changed. */
export const lastChange = (medicines) =>
  medicines.map((m) => m.updatedOn ?? m.stoppedOn ?? '').filter(Boolean).sort().at(-1) ?? null;

// WinAnsi matches Unicode for the Latin-1 range, which covers Portuguese.
const OTHER = { '–': 0x96, '—': 0x97, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '•': 0x95, '€': 0x80, '…': 0x85 };
const encode = (text) =>
  [...text.normalize('NFC')].map((c) => {
    const code = OTHER[c] ?? c.codePointAt(0);
    const byte = code > 255 ? 63 : code;
    const char = String.fromCharCode(byte);
    return '\\()'.includes(char) ? `\\${char}` : char;
  }).join('');

/** Draws the pages, with the font size given. Returns each page's drawing commands. */
function draw({ personName, healthNumber, changedOn, rows }, size) {
  const pages = [];
  let commands;
  let y;
  const leading = size * 1.25;
  const left = PAGE.margin;
  const xs = WIDTHS.reduce((acc, w) => [...acc, acc.at(-1) + w], [left]);
  const text = (x, top, value, { bold = false, at = size } = {}) =>
    commands.push(`BT /F${bold ? 2 : 1} ${at} Tf ${x.toFixed(2)} ${(PAGE.height - top).toFixed(2)} Td (${encode(value)}) Tj ET`);
  const line = (x1, y1, x2, y2) =>
    commands.push(`${x1} ${(PAGE.height - y1).toFixed(2)} m ${x2} ${(PAGE.height - y2).toFixed(2)} l S`);

  /** `cells` are [first column, columns spanned, lines of {text, bold}, centred]. */
  const row = (cells, shaded) => {
    const height = Math.max(1, ...cells.map((c) => c[2].length)) * leading + PADDING * 2;
    if (shaded) commands.push(`0.9 g ${left} ${(PAGE.height - y - height).toFixed(2)} ${xs.at(-1) - left} ${height.toFixed(2)} re f 0 g`);
    for (const [column, span, lines, centred] of cells) {
      const x = xs[column];
      const width = xs[column + span] - x;
      lines.forEach(({ text: value, bold }, i) => {
        const offset = centred ? (width - widthOf(value, size, bold)) / 2 : PADDING;
        text(x + offset, y + PADDING + size + i * leading, value, { bold });
      });
      line(x, y, x, y + height);
    }
    line(xs.at(-1), y, xs.at(-1), y + height);
    line(left, y, xs.at(-1), y);
    line(left, y + height, xs.at(-1), y + height);
    y += height;
  };
  const cell = (column, value, { bold = false, centred = false, span = 1 } = {}) => {
    const width = xs[column + span] - xs[column] - PADDING * 2;
    return [column, span, wrap(value, width, size, bold).map((t) => ({ text: t, bold })), centred];
  };

  const startPage = () => {
    commands = ['0.5 w'];
    pages.push(commands);
    y = PAGE.margin;
    text(left, y + 18, 'Medicação habitual', { bold: true, at: 18 });
    text(left, y + 38, personName, { bold: true, at: 12 });
    const facts = [healthNumber && `N.º de utente: ${healthNumber}`, changedOn && `Última atualização: ${ptDate(changedOn)}`].filter(Boolean);
    if (facts.length) text(left, y + 54, facts.join('     '), { at: 10 });
    y += 66;
    row(HEADINGS.map((h, i) => cell(i, h, { bold: true, centred: i > 0 && i < 6 })), true);
  };

  startPage();
  for (const item of rows) {
    const name = cell(0, item.name);
    name[2].push(...cell(0, item.brand, { bold: true })[2]);
    const cells = [
      name,
      ...(item.span ? [cell(1, item.span, { centred: true, span: 5 })] : item.slots.map((v, i) => cell(i + 1, v, { centred: true }))),
      cell(6, item.notes),
    ];
    const height = Math.max(1, ...cells.map((c) => c[2].length)) * leading + PADDING * 2;
    if (y + height > PAGE.height - PAGE.margin) startPage();
    row(cells);
  }
  return pages;
}

/** The bytes of the file. The letters shrink, down to 7 points, to keep it on one page. */
export function tablePdf(table) {
  let pages;
  for (let size = 11; size >= 7; size -= 1) {
    pages = draw(table, size);
    if (pages.length === 1) break;
  }

  const fonts = ['Helvetica', 'Helvetica-Bold'];
  const pageId = (i) => 5 + i * 2;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    ...fonts.map((name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`),
    ...pages.flatMap((commands, i) => {
      const content = commands.join('\n');
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId(i) + 1} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      ];
    }),
  ];
  // Every character is one byte, so lengths of the string are offsets in the file.
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return { bytes: Uint8Array.from(pdf, (c) => c.charCodeAt(0)), pages: pages.length };
}
