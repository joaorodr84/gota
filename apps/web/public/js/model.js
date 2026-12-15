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
    const measurement = { ...result, date: report.collectedOn, lab: report.lab, value: result.number ?? result.text };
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
 * null where a report lacks the test. Takes what buildTests made of the whole history.
 */
export function compareReports(tests, reportIds) {
  return tests.flatMap((test) => {
    const sides = reportIds.map((id) => test.measurements.find((m) => m.reportId === id) ?? null);
    if (sides.every((m) => m === null)) return [];
    const out = sides.some((m) => m?.flag === 'high' || m?.flag === 'low');
    return { ...test, sides, out };
  });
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
