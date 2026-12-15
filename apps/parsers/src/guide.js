// Reads a Portuguese prescription guide ("Guia de Tratamento para o Utente").
// The format, and what is not yet known about it, is in docs/prescription-guide.md.
//
// Like the lab parsers it never guesses: what it cannot read is reported in `warnings`.

import { toLines } from './engine.js';

const TITLE = 'Guia de Tratamento para o Utente';
const NUMBER_LABEL = 'Guia de tratamento da prescrição n.º:';

// The table's columns, by x in points. See "An item" in the spec.
const NUMBER_END = 35;
const QUANTITY = 400;
const VALIDITY = 430;
const CHARGES = 480;
// An item's number is centred on its name block, so the name starts a little above it.
const ABOVE_NUMBER = 12;

export const isGuide = (pages) => pages.some((words) => words.some((w) => w.text.includes(TITLE)));

/** What is printed after `label` on its own line: in the same string or the next ones. */
function after(lines, label) {
  for (const { words } of lines) {
    const at = words.findIndex((w) => w.text.includes(label));
    if (at < 0) continue;
    const inside = words[at].text.slice(words[at].text.indexOf(label) + label.length).trim();
    if (inside) return inside;
    const next = words[at + 1];
    // Another label on the same line means this one was left empty.
    return next && !next.text.endsWith(':') ? next.text.trim() : '';
  }
  return null;
}

/** "Substance [Brand], 20 mg, Form, Packaging - 28 unidade(s)" */
export function medicineParts(description) {
  const found = /^(.+?)(?:\s*\[([^\]]+)\])?,\s*([^,]+),\s*([^,]+),\s*(.+?)\s*-\s*(\d+)\s*unidade\(s\)$/.exec(description);
  if (!found) return null;
  const [, substance, brand, strength, form, packaging, units] = found;
  return { substance, brand: brand ?? null, strength, form, packaging, units: Number(units) };
}

function readItem(number, rows, words, warnings) {
  const column = (from, to) => words.filter((w) => w.x >= from && w.x < to).map((w) => w.text);
  const text = rows.map((line) => line.words.map((w) => w.text).join(' '));
  const end = text.findIndex((line) => line.includes('unidade(s)'));
  const description = end < 0 ? text.join(' ') : text.slice(0, end + 1).join(' ');
  const parts = medicineParts(description);
  const [quantity] = column(QUANTITY, VALIDITY);
  const [validUntil] = column(VALIDITY, CHARGES);
  const cost = /€\s*(\d+(?:\.\d+)?)/.exec(column(CHARGES, Infinity).join(' '));

  if (end < 0) warnings.push(`item ${number}: no "unidade(s)" found`);
  else if (!parts) warnings.push(`item ${number}: the medicine could not be split into its parts`);
  if (!/^\d+$/.test(quantity ?? '')) warnings.push(`item ${number}: no quantity`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil ?? '')) warnings.push(`item ${number}: no validity date`);

  return {
    line: number,
    description,
    ...(parts ?? { substance: null, brand: null, strength: null, form: null, packaging: null, units: null }),
    instructions: end < 0 ? '' : text.slice(end + 1).join(' '),
    quantity: /^\d+$/.test(quantity ?? '') ? Number(quantity) : null,
    validUntil: /^\d{4}-\d{2}-\d{2}$/.test(validUntil ?? '') ? validUntil : null,
    maxCost: cost ? Number(cost[1]) : null,
  };
}

/** The items of one page's table. */
function readTable(words, warnings) {
  const header = words.find((w) => w.text.startsWith('DCI / Nome'));
  const footer = words.find((w) => w.text.startsWith('*Os preços'));
  if (!header || !footer) {
    warnings.push('the medicine table was not found');
    return [];
  }
  // The header takes two lines ("Validade da / prescrição").
  const table = words.filter((w) => w.y > header.y + 6 && w.y < footer.y);
  const numbers = table.filter((w) => w.x < NUMBER_END && /^\d{1,2}$/.test(w.text)).sort((a, b) => a.y - b.y);
  const starts = numbers.map((w) => w.y - ABOVE_NUMBER);
  const loose = table.filter((w) => !numbers.includes(w) && (w.y < (starts[0] ?? Infinity) || w.x < NUMBER_END));
  if (loose.length > 0) warnings.push(`text in the table belongs to no item: ${loose.map((w) => w.text).join(' ')}`);

  return numbers.map((number, i) => {
    const inside = table.filter((w) => w !== number && w.x >= NUMBER_END && w.y >= starts[i] && w.y < (starts[i + 1] ?? Infinity));
    const rows = toLines(inside.filter((w) => w.x < QUANTITY), 3);
    return readItem(Number(number.text), rows, inside, warnings);
  });
}

export function parseGuide(pages) {
  if (!isGuide(pages)) throw new Error('This is not a prescription guide');
  const warnings = [];
  const lines = toLines(pages[0]);
  const all = pages.flat();

  // The number is printed a few points above its label, between barcode asterisks.
  const label = pages[0].find((w) => w.text.includes(NUMBER_LABEL));
  const digits = pages[0]
    .filter((w) => label && Math.abs(w.y - label.y) <= 12)
    .map((w) => w.text.replace(NUMBER_LABEL, '').replace(/[*\s]/g, ''))
    .find((text) => /^\d{19}$/.test(text));

  const field = (name, value) => {
    if (value === null || value === undefined || value === '') warnings.push(`${name} not found`);
    return value || null;
  };
  const code = (name, text, length) =>
    field(name, new RegExp(`^\\d{${length}}$`).exec((text ?? '').replace(/[*\s]/g, ''))?.[0]);

  const items = pages.flatMap((words) => readTable(words, warnings));
  if (items.length === 0) warnings.push('no medicines were found');
  if (items.some((item, i) => item.line !== i + 1)) warnings.push('the item numbers have a gap: is a page missing?');

  const total = Math.max(0, ...all.map((w) => Number(/Pág\. \d+ de (\d+)/.exec(w.text)?.[1] ?? 0)));
  if (total && total !== pages.length) warnings.push(`the guide has ${total} pages and ${pages.length} were read`);

  return {
    prescriptionNumber: field('prescription number', digits),
    issuedOn: field('date', /\d{4}-\d{2}-\d{2}/.exec(after(lines, 'Data:') ?? '')?.[0]),
    patientName: field('patient name', after(lines, 'Utente:')),
    place: after(lines, 'Local de Prescrição:') || null,
    prescriber: after(lines, 'Prescritor:') || null,
    phone: after(lines, 'Telefone:') || null,
    software: /Médica, v([\d.]+)/.exec(all.map((w) => w.text).join(' '))?.[1] ?? null,
    accessCode: code('access code', after(lines, 'Código de Acesso e Dispensa:'), 6),
    optionCode: code('option code', after(lines, 'Código de Opção:'), 4),
    items,
    warnings,
  };
}
