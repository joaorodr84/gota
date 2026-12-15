// What the results page shows, worked out from the stored history. No DOM here.

export const LABS = { labeto: 'LABETO', testit: 'TEST IT Lab', affidea: 'Affidea', chau: 'J. M. Chau', unilabs: 'Unilabs' };

export const GROUPS = [
  ['groupCount', /^(erythrocytes|haemoglobin|haematocrit|mcv|mch|mchc|rdw|leucocytes|neutrophils|eosinophils|basophils|lymphocytes|monocytes|platelets|mpv|pdw)(_pct)?$/],
  ['groupKidney', /^(glucose|glucose_average|hba1c|hba1c_ifcc|urea|creatinine|egfr|uric_acid)$/],
  ['groupLipids', /^(cholesterol_|atherogenic|triglycerides)/],
  ['groupLiver', /^(ast|alt|ggt|ldh|alkaline_phosphatase|bilirubin_)/],
  ['groupSalts', /^(sodium|potassium|chloride)$/],
  ['groupClotting', /^(esr|prothrombin_|inr|aptt)/],
  ['groupOther', /^(crp|psa_total|folate|vitamin_b12|ft4|tsh)$/],
  ['groupUrine', /^urine_/],
];

/**
 * The limits a measurement is judged against. `source` is "report" (its own),
 * "lab:<id>" (that lab's latest) or "range:<id>" (one particular printed range).
 * A choice with nothing for this test and unit falls back to the report's own.
 */
export function limitsFor(measurement, source, references) {
  const own = { low: measurement.low, high: measurement.high, lab: measurement.lab, fallback: false };
  if (source === 'report') return own;
  const [kind, key] = source.split(':');
  const chosen = references
    .filter((r) => r.test === measurement.test && r.unit === measurement.unit)
    .filter((r) => (kind === 'lab' ? r.lab === key : r.id === Number(key)))
    .sort((a, b) => a.lastSeen.localeCompare(b.lastSeen))
    .at(-1);
  return chosen ? { low: chosen.low, high: chosen.high, lab: chosen.lab, fallback: false } : { ...own, fallback: true };
}

/**
 * One entry per test, oldest measurement first. `current` is the measurement the row shows: the
 * latest one, or the one from `reportId`, which leaves out the tests that report does not have.
 * `flagFor` is the parsers' own rule.
 */
export function buildTests(history, choice, flagFor, reportId = null) {
  const reports = new Map(history.reports.map((r) => [r.id, r]));
  const tests = new Map();
  for (const result of history.results) {
    const report = reports.get(result.reportId);
    const measurement = { ...result, date: report.collectedOn, lab: report.lab, earlier: report.earlier, value: result.number ?? result.text };
    const source = choice.tests[result.test] ?? choice.default;
    measurement.limits = limitsFor(measurement, source, history.references);
    measurement.flag = flagFor(measurement.value, measurement.comparator, measurement.limits);
    if (!tests.has(result.test)) tests.set(result.test, []);
    tests.get(result.test).push(measurement);
  }
  return [...tests].flatMap(([id, measurements]) => {
    measurements.sort((a, b) => a.date.localeCompare(b.date));
    const current = reportId === null ? measurements.at(-1) : measurements.find((m) => m.reportId === reportId);
    if (!current) return [];
    // Numbers in different units do not belong on one line.
    const series = measurements.filter((m) => typeof m.value === 'number' && m.unit === current.unit);
    const mixedUnits = measurements.some((m) => typeof m.value === 'number' && m.unit !== current.unit);
    const out = current.flag === 'high' || current.flag === 'low';
    return { id, measurements, current, series, mixedUnits, out };
  });
}

/**
 * The tests found in either of two reports, with one side per report in the order asked for,
 * null where a report lacks the test. `change` is what happened between the two, oldest first, and
 * null when only one has the test. Takes what buildTests made of the whole history.
 */
export function compareReports(tests, reportIds) {
  return tests.flatMap((test) => {
    const sides = reportIds.map((id) => test.measurements.find((m) => m.reportId === id) ?? null);
    if (sides.every((m) => m === null)) return [];
    const out = sides.some((m) => m?.flag === 'high' || m?.flag === 'low');
    return { ...test, sides, out, change: changeBetween(...sides) };
  });
}

/** How many of the tests in both reports left their range, came back to it, or crossed no limit. */
export function countCrossings(rows) {
  const count = { out: 0, back: 0, none: 0 };
  for (const { change } of rows) {
    if (change) count[!change.crossed ? 'none' : change.crossed === 'back' ? 'back' : 'out'] += 1;
  }
  return count;
}

const isOut = (flag) => flag === 'high' || flag === 'low';

/**
 * What happened to one test between two measurements, oldest first; null when either is missing.
 *
 * `delta` is given only for two exact numbers in one unit. Otherwise `reason` says why: "units",
 * "bound" (a "<" or ">" value has no distance to another) or, for a word, "same" or "different".
 * `crossed` compares the flags, each judged against its own side's limits, so `limitsDiffer`
 * says when the limits moved too and not only the value.
 */
export function changeBetween(older, newer) {
  if (!older || !newer) return null;
  const numeric = typeof older.value === 'number' && typeof newer.value === 'number';
  const change = { delta: null, percent: null, crossed: null, limitsDiffer: false, reason: null };

  if (older.flag === 'normal' && isOut(newer.flag)) change.crossed = newer.flag;
  else if (isOut(older.flag) && newer.flag === 'normal') change.crossed = 'back';
  else if (isOut(older.flag) && isOut(newer.flag) && older.flag !== newer.flag) change.crossed = newer.flag;

  // Limits in another unit differ by definition, so only the units are mentioned.
  if (numeric && older.unit !== newer.unit) return { ...change, reason: 'units' };
  change.limitsDiffer = older.limits.low !== newer.limits.low || older.limits.high !== newer.limits.high;
  if (!numeric) return { ...change, reason: older.value === newer.value ? 'same' : 'different' };
  if (older.comparator || newer.comparator) return { ...change, reason: 'bound' };

  // Rounding hides binary noise such as 14.2 - 14.1.
  change.delta = Math.round((newer.value - older.value) * 1e6) / 1e6;
  // A percentage of a percentage reads as points, so "%" tests get the difference alone.
  if (older.value !== 0 && newer.unit !== '%') change.percent = Math.round((change.delta / Math.abs(older.value)) * 100);
  return change;
}

export function groupTests(tests) {
  const order = (id) => GROUPS.findIndex(([, pattern]) => pattern.test(id));
  return GROUPS.map(([key], index) => [key, tests.filter((test) => order(test.id) === index)]).filter(
    ([, list]) => list.length > 0,
  );
}

/** Where the posts and the dot go, each as a fraction of the track. */
export function gaugePositions(value, { low, high }) {
  if (typeof value !== 'number' || (low === null && high === null)) return null;
  const span = low !== null && high !== null ? high - low || 1 : Math.abs(high ?? low) || 1;
  const from = low !== null ? low - span * 0.5 : Math.min(0, value);
  const to = high !== null ? high + span * 0.5 : Math.max(low + span, value);
  const at = (n) => (n === null ? null : Math.min(1, Math.max(0, (n - from) / (to - from || 1))));
  return { low: at(low), high: at(high), value: at(value) };
}

/** The report to compare a report with: the one before it that is a whole report, or null. */
export function previousReport(reports, id) {
  const ordered = reports.filter((r) => !r.earlier).sort((a, b) => a.collectedOn.localeCompare(b.collectedOn) || a.id - b.id);
  const at = ordered.findIndex((r) => r.id === id);
  return at > 0 ? ordered[at - 1] : null;
}

/** The time between two dates, in the unit a person would say it in. */
export function timeBetween(from, to) {
  const days = Math.round(Math.abs(Date.parse(to) - Date.parse(from)) / 86_400_000);
  if (days < 60) return { unit: 'days', count: days };
  const months = Math.round(days / (365.25 / 12));
  if (months < 24) return { unit: 'months', count: months };
  return { unit: 'years', count: Math.round(months / 12) };
}
