// Checks a report data file (docs/report-data.md) before it is saved. Unlike a PDF, nothing here
// was read by a parser of ours, so two kinds of answer come out:
// - problems: the file does not follow the format, and nothing in it can be saved;
// - warnings: it follows the format but contradicts itself, which is what a misread digit does.
// The shape is written out here rather than run from the schema file, which would need a
// validator library for one file and could not say the two things above apart.
import { CATALOG, convertUnit, flagFor, LABS, toNumber } from '@gota/parsers';

// The labs with a parser, and those only known from scans. A list, so a typo cannot found a new
// lab; a new one needs a line here and its name in the web app's LABS.
export const IMPORT_LABS = [...LABS.map((lab) => lab.id), 'unilabs'];

/** Reports without a number can only be told apart by lab and date. */
export const sameReport = (a, b) =>
  a.lab === b.lab && a.collectedOn === b.collectedOn &&
  (!a.reportNumber || !b.reportNumber || a.reportNumber === b.reportNumber);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.length <= 2000;
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
export const isDate = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const textOrNull = (v) => v === null || isText(v);
const range = (v) =>
  v === null ||
  (isObject(v) && Object.keys(v).sort().join() === 'high,low' && [v.low, v.high].every((n) => n === null || isNumber(n)) &&
    !(v.low !== null && v.high !== null && v.low > v.high));
const list = (check, max) => (v) => Array.isArray(v) && v.length <= max && v.every(check);

/** Each key with its check; a key ending in "?" may be left out. An unknown key is a problem. */
function shape(value, fields, at, problems) {
  if (!isObject(value)) {
    problems.push(`${at}: expected an object`);
    return false;
  }
  const before = problems.length;
  const known = new Set();
  for (const [field, check] of Object.entries(fields)) {
    const key = field.replace('?', '');
    known.add(key);
    if (!(key in value)) {
      if (!field.endsWith('?')) problems.push(`${at}.${key}: missing`);
    } else if (!check(value[key])) problems.push(`${at}.${key}: not valid`);
  }
  for (const key of Object.keys(value)) if (!known.has(key)) problems.push(`${at}.${key}: unknown field`);
  return problems.length === before;
}

const RESULT = {
  test: (v) => Object.hasOwn(CATALOG, v),
  specimen: (v) => v === 'blood' || v === 'urine',
  value: (v) => isNumber(v) || (isText(v) && v !== ''),
  comparator: (v) => v === null || v === '<' || v === '>',
  unit: textOrNull,
  reference: range,
  flag: (v) => [null, 'low', 'normal', 'high'].includes(v),
  printed: isObject,
  'alternate?': isObject,
};

/** The printed text turned into the stored unit, or null when that cannot be worked out. */
function fromPrinted(r) {
  const number = toNumber(r.printed.value.replace(/^\s*[<>]\s*/, ''));
  if (number === null) return null;
  if (r.test === 'urine_density') return number < 2 ? number * 1000 : number;
  if (!r.printed.unit || r.printed.unit === r.unit) return number;
  const conversion = convertUnit(r.printed.unit);
  return conversion?.[0] === r.unit ? number * conversion[1] : null;
}

/** Specific gravity is stored as 1015, whichever way it is written: the parsers' own rule. */
function oneDensityScale(r) {
  if (r.test !== 'urine_density' || typeof r.value !== 'number' || r.value >= 2) return r;
  const scale = (n) => (n === null ? null : Math.round(n * 1e9) / 1e6);
  const reference = r.reference && { low: scale(r.reference.low), high: scale(r.reference.high) };
  return { ...r, value: scale(r.value), reference };
}

function checkResult(result, at, problems, warnings) {
  if (!shape(result, RESULT, at, problems)) return;
  const { test, value, comparator, unit, reference, flag, printed, alternate } = oneDensityScale(result);
  const before = problems.length;
  shape(printed, { value: isText, unit: textOrNull }, `${at}.printed`, problems);
  if (alternate !== undefined) {
    const value_ = (v) => isNumber(v) || isText(v);
    shape(alternate, { value: value_, unit: isText, reference: range }, `${at}.alternate`, problems);
  }
  if (CATALOG[test].specimen !== result.specimen) problems.push(`${at}.specimen: ${test} is measured in ${CATALOG[test].specimen}`);
  const expected = CATALOG[test].unit;
  if (expected && typeof value === 'number' && unit !== expected) {
    problems.push(`${at}.unit: ${test} is stored in ${expected}, the file says ${unit ?? 'none'}`);
  }
  if (problems.length > before) return;

  const read = fromPrinted({ test, printed, unit });
  if (read !== null && (typeof value !== 'number' || Math.abs(read - value) > Math.abs(value) * 1e-6)) {
    warnings.push(`${test}: the value ${value} does not match the printed "${printed.value}"`);
  }
  const judged = flagFor(value, comparator, reference);
  if (flag !== null && judged !== null && flag !== judged) {
    warnings.push(`${test}: marked "${flag}", but the value and range give "${judged}"`);
  }
}

const REPORT = {
  lab: (v) => IMPORT_LABS.includes(v),
  collectedOn: isDate,
  reportNumber: isText,
  requestedBy: isText,
  'source?': (v) => v === 'PDF text' || v === 'read from a scan',
  results: (v) => Array.isArray(v) && v.length > 0 && v.length <= 300,
  notes: list(isText, 100),
};

const EARLIER = {
  collectedOn: isDate,
  takenFrom: (v) => Array.isArray(v) && v.length > 0 && v.every(isDate),
  results: (v) => Array.isArray(v) && v.length > 0 && v.length <= 300,
};

/**
 * Old values that a later report prints beside its own. The file gives them no lab, so they take
 * the lab of the earliest report that printed them, the one nearest in time to the measurement.
 * Rejected: a lab "unknown", which would have no name, no limits and no place in the lab filter.
 */
function checkEarlier(entry, at, reports, problems) {
  const warnings = [];
  if (!shape(entry, EARLIER, at, problems)) return null;
  entry.results.forEach((result, j) => {
    const where = `${at}.results[${j}]`;
    checkResult(result, where, problems, warnings);
    // A range or flag here could only have been copied from another date.
    if (result?.reference || result?.flag || result?.alternate) {
      problems.push(`${where}: an earlier value has no reference, flag or alternate`);
    }
  });
  const tests = entry.results.map((r) => r?.test);
  for (const test of new Set(tests.filter((id, j) => tests.indexOf(id) !== j))) warnings.push(`${test}: listed more than once`);
  const printedBy = reports
    .filter((r) => r && entry.takenFrom.includes(r.collectedOn))
    .sort((a, b) => a.collectedOn.localeCompare(b.collectedOn))[0];
  if (!printedBy) problems.push(`${at}.takenFrom: no report in the file has these dates`);
  const results = problems.length > 0 ? entry.results : entry.results.map(oneDensityScale);
  return { collectedOn: entry.collectedOn, lab: printedBy?.lab, results, warnings };
}

export function checkImport(data) {
  const problems = [];
  const root = {
    person: isObject,
    reports: (v) => Array.isArray(v) && v.length > 0 && v.length <= 200,
    'earlierResults?': (v) => Array.isArray(v) && v.length <= 200,
  };
  if (!shape(data, root, 'file', problems)) return { problems };
  shape(data.person, {
    name: (v) => isText(v) && v.trim() !== '' && v.length <= 200,
    birthDate: (v) => v === '' || v === null || isDate(v),
    beneficiaryNumber: (v) => textOrNull(v) && (v?.length ?? 0) <= 40,
  }, 'person', problems);

  const reports = data.reports.map((report, i) => {
    const at = `reports[${i}]`;
    const warnings = [];
    if (!shape(report, REPORT, at, problems)) return null;
    report.results.forEach((result, j) => checkResult(result, `${at}.results[${j}]`, problems, warnings));
    const tests = report.results.map((r) => r?.test);
    for (const test of new Set(tests.filter((id, j) => tests.indexOf(id) !== j))) warnings.push(`${test}: listed more than once`);
    const results = problems.length > 0 ? report.results : report.results.map(oneDensityScale);
    return { ...report, results, reportNumber: report.reportNumber || null, requestedBy: report.requestedBy || null, warnings };
  });
  reports.forEach((report, i) => {
    const first = report ? reports.findIndex((other) => other && sameReport(other, report)) : i;
    if (first < i) problems.push(`reports[${i}]: same lab, date and number as reports[${first}]`);
  });
  const earlier = (data.earlierResults ?? []).map((entry, i) =>
    checkEarlier(entry, `earlierResults[${i}]`, reports, problems));
  earlier.forEach((entry, i) => {
    const first = entry ? earlier.findIndex((other) => other?.collectedOn === entry.collectedOn) : i;
    if (first < i) problems.push(`earlierResults[${i}]: same date as earlierResults[${first}]`);
  });
  if (problems.length > 0) return { problems: problems.slice(0, 50) };

  const { name, birthDate, beneficiaryNumber } = data.person;
  return {
    problems,
    person: { name: name.trim(), birthDate: birthDate || null, beneficiaryNumber: beneficiaryNumber || null },
    reports,
    earlier,
  };
}
