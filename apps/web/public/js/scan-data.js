// What the scan screen holds, turned into the report data file the import already checks and saves.
// Kept apart from the screen so it can be tested without a browser.

// The catalogue and the parsers' own rules are handed in: the browser serves them under /shared/,
// which a test running in Node cannot import from.
export function scanData({ CATALOG, flagFor, toNumber }) {
  const comma = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));

  const emptyRow = () => ({ test: '', value: '', low: '', high: '', checked: false, read: null });

  /** One row per result OCR managed to read, none of them ticked. */
  const rowsFromParsed = (results) =>
    results.map((r) => ({
      test: r.test,
      value: `${r.comparator ?? ''}${typeof r.value === 'number' ? comma(r.value) : r.value}`,
      low: comma(r.reference?.low),
      high: comma(r.reference?.high),
      checked: false,
      read: r,
    }));

  const limit = (text) => (text.trim() === '' ? null : toNumber(text));

  /** What still stands between a row and saving, as a translation key, or null. */
  function rowProblem(row, rows) {
    if (!row.test) return 'scanNoTest';
    if (!row.value.trim()) return 'scanNoValue';
    if ([row.low, row.high].some((t) => t.trim() !== '' && toNumber(t) === null)) return 'scanBadLimit';
    const [low, high] = [limit(row.low), limit(row.high)];
    if (low !== null && high !== null && low > high) return 'scanBadLimit';
    if (rows.filter((other) => other.test === row.test).length > 1) return 'scanTwice';
    return row.checked ? null : 'scanUnchecked';
  }

  function result(row) {
    const typed = row.value.trim();
    const [, comparator = null, rest] = /^([<>])?\s*(.*)$/.exec(typed);
    const value = toNumber(rest) ?? typed;
    const low = limit(row.low);
    const high = limit(row.high);
    const reference = low === null && high === null ? null : { low, high };
    const unit = typeof value === 'number' ? CATALOG[row.test].unit || null : null;
    const sign = typeof value === 'number' ? comparator : null;
    // A value left as OCR read it keeps what the paper printed, unit and second unit included.
    const kept = row.read?.test === row.test && rowsFromParsed([row.read])[0].value === typed;
    return {
      test: row.test,
      specimen: CATALOG[row.test].specimen,
      value,
      comparator: sign,
      unit: kept ? row.read.unit : unit,
      reference,
      flag: flagFor(value, sign, reference),
      printed: kept ? row.read.printed : { value: typed, unit: null },
      ...(kept && row.read.alternate && { alternate: row.read.alternate }),
    };
  }

  const reportFile = ({ person, lab, collectedOn, reportNumber, requestedBy, rows }) => ({
    person: {
      name: person.name,
      birthDate: person.birthDate ?? null,
      beneficiaryNumber: person.beneficiaryNumber ?? null,
    },
    reports: [{
      lab,
      collectedOn,
      reportNumber: reportNumber.trim(),
      requestedBy: requestedBy.trim(),
      source: 'read from a scan',
      results: rows.map(result),
      notes: [],
    }],
  });

  return { emptyRow, rowsFromParsed, rowProblem, reportFile };
}
