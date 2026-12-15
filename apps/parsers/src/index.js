import { parseWithLab, toLines } from './engine.js';
import labeto from './labs/labeto.js';
import testit from './labs/testit.js';
import affidea from './labs/affidea.js';
import chau from './labs/chau.js';

export { extractPages } from './pdf.js';
export { CATALOG, convertUnit } from './catalog.js';
export { flagFor } from './engine.js';
export { toNumber } from './text.js';
export { isGuide, medicineParts, parseGuide } from './guide.js';
export const LABS = [labeto, testit, affidea, chau];

/** The report as plain text, one printed line per line: what `detect` and `report` search. */
export const asText = (pages) =>
  pages
    .flatMap((words) => toLines(words).map((l) => l.words.map((w) => w.text).join(' ')))
    .join('\n');

/** `scanned` relaxes what OCR cannot be relied on to keep; see parseWithLab. */
export function parseReport(pages, options) {
  const text = asText(pages);
  const matching = LABS.filter((lab) => lab.detect(text));
  if (matching.length !== 1) {
    throw new Error(
      matching.length === 0
        ? 'Unknown lab: no parser recognises this report'
        : `Several parsers claim this report: ${matching.map((l) => l.id).join(', ')}`,
    );
  }
  const [lab] = matching;
  const report = lab.report(text, pages[0]);
  const parsed = parseWithLab(lab, pages, options);
  if (!report.collectedOn) parsed.warnings.push('collection date not found');
  return { lab: lab.id, ...report, ...parsed };
}
