// Small helpers for the way Portuguese lab reports write things.

/** Lower case without accents, so "Glicémia" and "glicemia" compare equal. */
export const plain = (text) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** "2,5" -> 2.5. Returns null for anything that is not a number. */
export function toNumber(text) {
  const clean = text.trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : null;
}

/** "28/11/2025" -> "2025-11-28", or null. */
export function toIsoDate(text) {
  const found = /(\d{2})[/-](\d{2})[/-](\d{4})/.exec(text ?? '');
  return found ? `${found[3]}-${found[2]}-${found[1]}` : null;
}

const NUMBER = String.raw`\d+(?:,\d+)?`;

/**
 * Every range printed in a reference cell, in order. A differential count has two
 * (absolute, then percentage): "2,00-7,00 (40-80%)".
 */
export function parseRanges(text) {
  const pattern = new RegExp(
    String.raw`(<\s*)?(${NUMBER})\s*-\s*(?:<\s*)?(${NUMBER})|([<>])\s*=?\s*(${NUMBER})`,
    'g',
  );
  return [...text.matchAll(pattern)].map((m) => {
    // "< 6,5 - < 28,6" is two upper limits (per field, per µL), not a range.
    if (m[1] && /-\s*</.test(m[0])) return { low: null, high: toNumber(m[2]) };
    // "<1-2" means the lower end is "under 1": only the upper limit is usable.
    if (m[2] !== undefined) return { low: m[1] ? null : toNumber(m[2]), high: toNumber(m[3]) };
    return m[4] === '<'
      ? { low: null, high: toNumber(m[5]) }
      : { low: toNumber(m[5]), high: null };
  });
}
