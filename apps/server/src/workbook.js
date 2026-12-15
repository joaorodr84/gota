// Turns the medication workbook (described in docs/medication.md) into medicines and
// prescriptions for the user to check. Nothing is saved here, and nothing is guessed: what does
// not fit is listed in `warnings`.
import { isDate } from './medication-input.js';
import { readWorkbook } from './xlsx.js';

const SUMMARY = 'Resumo';
// The sheet that is copied to start a new prescription. It can hold leftover lines.
const TEMPLATE = 'Prescrição base';
const SLOT_COLUMNS = { breakfast: 'B', lunch: 'C', snack: 'D', dinner: 'E', bedtime: 'F' };
const FIRST_ITEM = 10;

const string = (value) => (value === undefined ? '' : String(value).trim());

/** Excel counts days from 30 December 1899. */
function toDate(value) {
  if (typeof value === 'number' && value > 20_000 && value < 80_000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000).toISOString().slice(0, 10);
  }
  const written = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(string(value));
  const iso = written ? `${written[3]}-${written[2]}-${written[1]}` : string(value);
  return isDate(iso) ? iso : null;
}

/** "Name 20 mg (Brand)" */
export function splitName(full) {
  const branded = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(full);
  const [rest, brand] = branded ? [branded[1], branded[2]] : [full, ''];
  const found = /^(.*?)\s+(\d+(?:[.,]\d+)?\s*(?:mg|g|mcg|µg|ml|UI|%)(?:\/(?:\d+(?:[.,]\d+)?\s?)?[a-zµ]+)?)\s*$/i.exec(rest);
  return found ? { name: found[1].replace(/,$/, ''), strength: found[2], brand } : { name: rest, strength: '', brand };
}

function summary(sheet, warnings) {
  const medicines = [];
  for (let row = 2; row <= 500; row += 1) {
    const cell = (column) => sheet.cells.get(`${column}${row}`);
    const full = string(cell('A'));
    if (!full) continue;
    const slots = Object.fromEntries(Object.entries(SLOT_COLUMNS).map(([slot, column]) => {
      const value = cell(column) ?? 0;
      if (typeof value !== 'number' || value < 0 || value > 100) warnings.push({ type: 'amount', name: full });
      return [slot, typeof value === 'number' && value >= 0 && value <= 100 ? value : 0];
    }));
    const taken = Object.values(slots).some((v) => v > 0);
    const size = cell('J');
    const inUse = cell('G') === true;
    if (inUse && !taken) warnings.push({ type: 'as_needed', name: full });
    medicines.push({
      key: full,
      ...splitName(full),
      unitsPerPackage: typeof size === 'number' && size > 0 ? size : null,
      notes: string(cell('H')),
      purpose: string(cell('N')),
      inUse,
      schedule: taken ? { kind: 'daily', ...slots } : { kind: 'needed', amount: 0 },
    });
  }
  return medicines;
}

/** A sheet for one prescription, or null when it is not one (the empty template, the stock). */
function prescription(sheet, known, warnings) {
  const at = (ref) => sheet.cells.get(ref);
  if (!string(at('A1')).startsWith('Data da prescri')) return null;
  const issuedOn = toDate(at('B1'));
  if (!issuedOn) {
    if (at('B10') !== undefined) warnings.push({ type: 'no_date', name: sheet.name });
    return null;
  }
  const code = (value, length) => (typeof value === 'number' ? String(value).padStart(length, '0') : string(value));
  const items = [];
  for (let row = FIRST_ITEM; row <= FIRST_ITEM + 40; row += 1) {
    const full = string(at(`B${row}`));
    const quantity = at(`C${row}`);
    // The rows under the list build the pharmacy text, and have nothing in the quantity column.
    if (!full || quantity === undefined) continue;
    const validUntil = toDate(at(`D${row}`));
    const whole = Number.isInteger(quantity) && quantity >= 0 && quantity <= 999;
    if (!validUntil || !whole) {
      warnings.push({ type: 'bad_line', name: `${sheet.name}: ${full}` });
      continue;
    }
    if (!known.has(full)) warnings.push({ type: 'unmatched', name: `${sheet.name}: ${full}` });
    items.push({ description: full, medicine: known.has(full) ? full : null, packages: quantity, validUntil });
  }
  if (items.length === 0) return null;
  return {
    sheet: sheet.name,
    issuedOn,
    doctor: string(at('B2')),
    reason: string(at('B3')),
    number: string(at('B5')),
    accessCode: code(at('B6'), 6),
    optionCode: code(at('B7'), 4),
    items,
  };
}

export function readMedicationWorkbook(buffer) {
  const sheets = readWorkbook(buffer);
  const first = sheets.find((s) => s.name === SUMMARY);
  if (!first) throw new Error('no summary sheet');
  const warnings = [];
  const medicines = summary(first, warnings);
  const known = new Set(medicines.map((m) => m.key));
  if (sheets.some((s) => s.name === TEMPLATE && s.cells.has('B10'))) warnings.push({ type: 'template', name: TEMPLATE });
  const prescriptions = sheets
    .filter((s) => s !== first && s.name !== TEMPLATE)
    .map((s) => prescription(s, known, warnings))
    .filter(Boolean);
  return { medicines, prescriptions, warnings };
}
