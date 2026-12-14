// Builds a page of positioned words from rows: [y, [x, text], [x, text], ...].
// Every person and value in these tests is invented.
export const page = (...rows) =>
  rows.flatMap(([y, ...words]) => words.map(([x, text]) => ({ x, y, text })));

export const byId = (report) => Object.fromEntries(report.results.map((r) => [r.test, r]));
