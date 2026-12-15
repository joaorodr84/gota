// Reads a report using a lab definition (src/labs/*.js). See README.md.
//
// Every line that has something in the result column must end up accounted for:
// a known test, a second-unit line, or a line the lab definition says to ignore.
// Anything else becomes a warning, so a changed layout is noticed, not skipped.

import { CATALOG, convertUnit } from './catalog.js';
import { parseRanges, plain, toNumber } from './text.js';

// Names, values and units of one printed line can sit a few points apart.
const LINE_TOLERANCE = 4;

export function toLines(words, tolerance = LINE_TOLERANCE) {
  const lines = [];
  for (const word of [...words].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = lines.at(-1);
    if (line && word.y - line.y <= tolerance) line.words.push(word);
    else lines.push({ y: word.y, words: [word] });
  }
  for (const line of lines) line.words.sort((a, b) => a.x - b.x);
  return lines;
}

const cell = (line, [from, to], separator = ' ') =>
  line.words.filter((w) => w.x >= from && w.x < to).map((w) => w.text).join(separator);

/** The longest printed name that starts the line, so "bilirrubina total" beats "bilirrubina". */
function findTest(tests, name, specimen) {
  const wanted = plain(name);
  return tests
    .filter(([alias, id]) => {
      const start = plain(alias);
      return (
        CATALOG[id].specimen === specimen &&
        wanted.startsWith(start) &&
        /^($|[\s(\-.:])/.test(wanted.slice(start.length))
      );
    })
    .sort((a, b) => b[0].length - a[0].length)[0]?.[1];
}

export function flagFor(value, comparator, reference) {
  if (typeof value !== 'number' || !reference) return null;
  const { low, high } = reference;
  // "< 4" only proves a result is normal when 4 is itself inside the upper limit.
  if (comparator === '<') return low === null && high !== null && value <= high ? 'normal' : null;
  if (low !== null && value < low) return 'low';
  if (high !== null && value > high) return 'high';
  return low === null && high === null ? null : 'normal';
}

/** A printed value, unit and range turned into the stored form. */
function measure(testId, printed, printedUnit, range, warn, lab) {
  const test = CATALOG[testId];
  const found = /^([<>])?\s*(.+)$/.exec(printed.trim());
  const comparator = found?.[1] ?? null;
  const number = found ? toNumber(found[2]) : null;
  let factor = 1;
  let unit = printedUnit || test.unit;
  if (test.unit && printedUnit) {
    // Some PDFs draw the exponent of "x10^12/L" so that it is not in the text. The
    // power then follows from the test itself, and only for these two count units.
    const exponentLost = lab?.lostExponent && printedUnit.replace(/ /g, '') === 'x10/L' && /^10\^(9|12)\/L$/.test(test.unit);
    const conversion = exponentLost ? [test.unit, 1] : convertUnit(printedUnit);
    if (conversion && conversion[0] === test.unit) [unit, factor] = conversion;
    else warn(`${testId}: unit "${printedUnit}" cannot be converted to ${test.unit}`);
  }
  // Rounding hides binary noise such as 0.5 * 100.
  const scale = (n) => (n === null ? null : Math.round(n * factor * 1e6) / 1e6);
  // Specific gravity is printed as 1,015 by some labs and 1015 by others.
  if (testId === 'urine_density' && number !== null && number < 2) factor = 1000;
  const value = number === null ? printed.trim() : scale(number);
  const reference = range ? { low: scale(range.low), high: scale(range.high) } : null;
  // Specific gravity has no unit, whatever a lab writes beside it.
  if (testId === 'urine_density') unit = null;
  return {
    test: testId,
    specimen: test.specimen,
    value,
    comparator,
    unit: unit || null,
    reference,
    flag: flagFor(value, comparator, reference),
    printed: { value: printed.trim(), unit: printedUnit || null },
  };
}

const NUMBERS = /[<>]?\s*\d+(?:,\d+)?/g;

export function parseWithLab(lab, pages, { scanned = false } = {}) {
  const results = [];
  const notes = [];
  const warnings = [];
  const warn = (message) => warnings.push(message);
  const { columns } = lab;
  let specimen = 'blood';

  // A heading that names the test of the "Resultado" line under it.
  let pending = null;
  // In a repeated section (a culture reprints the sediment) an identical result is not a second one.
  let repeating = false;
  const add = (result) => {
    const same = results.find((r) => r.test === result.test);
    const identical = same && same.value === result.value && same.comparator === result.comparator;
    if (!(repeating && identical)) results.push(result);
  };

  pages.forEach((words, pageIndex) => {
    const lines = toLines(words, lab.lineTolerance);
    let header = lines.findIndex((l) => l.words.some((w) => lab.tableHeader.test(w.text)));
    // OCR often loses the header (small or boxed text). A scan is then read from its first
    // section heading; a PDF with a text layer is not, since there the header cannot go missing.
    if (header === -1 && scanned) {
      const first = lines.findIndex((l) => lab.sections.some((s) => s.pattern.test(l.words.map((w) => w.text).join(' '))));
      if (first !== -1) header = first - 1;
    }
    if (header === -1 && !(scanned && lines.some((l) => lab.sections.some((s) => s.pattern.test(l.words.map((w) => w.text).join(' ')))))) {
      warn(`page ${pageIndex + 1}: table header not found, page not read`);
      return;
    }
    let previous = null;

    for (const line of lines.slice(header + 1)) {
      if (line.y >= lab.footerY) break;
      const full = line.words.map((w) => w.text).join(' ');
      const section = lab.sections.find((s) => s.pattern.test(full));
      if (section) {
        specimen = section.specimen;
        repeating = lab.repeatedSection?.test(full) ?? false;
        previous = null;
        pending = null;
        continue;
      }
      const note = lab.notes.find((pattern) => pattern.test(full));
      if (note) {
        notes.push(full);
        continue;
      }
      const heading = lab.resultHeadings?.find(([pattern]) => pattern.test(full));
      if (heading) {
        pending = heading[1];
        previous = null;
        continue;
      }
      const override = lab.referenceLines?.find((r) => r.pattern.test(full));
      if (override) {
        // Without a test named, the line belongs to the result printed just above it.
        const target = override.test ? results.findLast((r) => r.test === override.test) : results.at(-1);
        const range = parseRanges(full).at(-1);
        if (target && range) {
          target.reference = range;
          target.flag = flagFor(target.value, target.comparator, range);
        }
        continue;
      }
      if (lab.ignore.some((pattern) => pattern.test(full))) continue;

      const name = cell(line, columns.name);
      const value = cell(line, columns.result);
      const unit = cell(line, columns.unit, '');
      const referenceText = cell(line, columns.reference);
      let testId = name ? findTest(lab.tests, name, specimen) : undefined;
      if (name === 'Resultado' && pending) [testId, pending] = [pending, null];
      // Words with no test name and no number are a remark under the result above.
      if (value && !name && !/^[<>]?\s*\d/.test(value)) {
        // The whole line: a long remark runs on into the other columns.
        notes.push(full);
        continue;
      }

      if (!value) {
        if (testId) warn(`${testId}: name found but no result`);
        continue;
      }
      if (!name && previous && lab.secondUnitLines) {
        previous.alternate = {
          value: toNumber(value) ?? value,
          unit,
          reference: parseRanges(referenceText)[0] ?? null,
        };
        previous = null;
        continue;
      }
      if (!testId) {
        warn(`page ${pageIndex + 1}: unread line "${full}"`);
        continue;
      }

      // "Risco Elevado > 5,0" names the bad side, so it is an upper limit, not a lower one.
      const ranges = lab.riskAbove?.test(referenceText)
        ? parseRanges(referenceText).map((r) => ({ low: null, high: r.low }))
        : parseRanges(referenceText);
      const numbers = value.match(NUMBERS) ?? [];
      const percentId = `${testId}_pct`;

      if (lab.dualUnits?.specimen === specimen && lab.dualUnits.tests.includes(testId)) {
        // Sediment counts are printed twice: per microscope field, then per µL.
        const [perField, perMicrolitre] = numbers;
        // The reference cell is two upper limits, "< per field - < per µL".
        const [fieldLimit, microlitreLimit] = (referenceText.match(NUMBERS) ?? []).map((n) => {
          const high = toNumber(n.replace(/[<>\s]/g, ''));
          return { low: null, high };
        });
        const result = measure(testId, perMicrolitre ?? value, '/uL', microlitreLimit, warn);
        result.alternate = { value: perField, unit: '/field', reference: fieldLimit ?? null };
        add(result);
        previous = null;
        continue;
      }

      if (percentId in CATALOG) {
        if (numbers.length < 2) {
          warn(`${testId}: expected a count and a percentage, got "${value}"`);
          continue;
        }
        const countUnit = lab.differentialUnit ?? unit;
        add(measure(testId, numbers[0], countUnit, ranges[0], warn, lab));
        add(measure(percentId, numbers[1], '%', ranges[1], warn));
        previous = null;
        continue;
      }

      // "9,99 (A)" carries a footnote mark that is not part of the value.
      const cleaned = value.replace(/\s*\([A-Z]\)$/, '');
      // What a lab writes in the unit column for a value that has no unit.
      const bare = unit === 'pH' || lab.blankUnits?.includes(unit) ? '' : unit;
      const result = measure(testId, cleaned, bare, ranges[0], warn, lab);
      add(result);
      previous = result;
    }
  });

  const seen = new Set();
  for (const result of results) {
    if (seen.has(result.test)) warn(`${result.test}: read more than once`);
    seen.add(result.test);
  }
  if (results.length === 0) warn('no results read');
  return { results, notes, warnings };
}
