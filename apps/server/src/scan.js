// Reads a scanned report with two local programs, pdftoppm (Poppler) and tesseract, into the same
// positioned words the parsers take from a PDF with a text layer. Nothing is sent anywhere and
// nothing is written to disk: the PDF and the page images only travel through pipes.
//
// OCR misreads digits and drops lines, so what comes out is a draft. The web app saves only what
// the user ticked against the page image.
import { spawn } from 'node:child_process';
import { HttpError } from './http.js';
import { LIMITS } from './limits.js';

/** Enough for print of 7 points and up; 200 lost decimal commas, 400 doubled the time. */
const DPI = 300;
/** For the picture beside the form, which only has to be legible. */
const VIEW_DPI = 100;
export const MAX_SCAN_PAGES = 8;
// Words closer than this, in PDF points, are one cell: a space is about 3, a column gap over 10.
const WORD_GAP = 5;
// One program on one page. The whole scan has its own, shorter-than-the-sum deadline (below).
const TIMEOUT_MS = 90_000;

const run = (command, args, input, timeout = TIMEOUT_MS) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], timeout });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', reject);
    // A program that exits without reading its input breaks the pipe; its exit code says why.
    child.stdin.on('error', () => {});
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`${command} failed (${code})`)));
    child.stdin.end(input);
  });

/** Tesseract's table of words into the parsers' words: {x, y, text} in PDF points, y downwards. */
export function wordsFromTsv(tsv, dpi = DPI) {
  const points = (pixels) => Math.round((pixels * 72) / dpi);
  const lines = new Map();
  for (const row of tsv.split('\n')) {
    const cells = row.split('\t');
    // Level 5 is a word; the levels above it are boxes around words.
    if (cells[0] !== '5' || !cells[11]?.trim()) continue;
    const [left, top, width, height] = cells.slice(6, 10).map(Number);
    const key = cells.slice(1, 5).join('.');
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push({ left, right: left + width, bottom: top + height, text: cells[11].trim() });
  }

  const words = [];
  for (const line of lines.values()) {
    line.sort((a, b) => a.left - b.left);
    // One baseline for the whole line, so a letter with a tail does not move its word down.
    const bottoms = line.map((w) => w.bottom).sort((a, b) => a - b);
    const y = points(bottoms[Math.floor(bottoms.length / 2)]);
    let cell = null;
    for (const word of line) {
      if (cell && points(word.left - cell.right) < WORD_GAP) {
        cell.text += ` ${word.text}`;
        cell.right = word.right;
      } else {
        cell = { x: points(word.left), y, text: word.text, right: word.right };
        words.push(cell);
      }
    }
  }
  // The dash of a range comes back as several different characters.
  // On faint print it also comes back as "=".
  const dashed = (text) => (text === '=' ? '-' : text.replace(/[—–]+-?/g, '-').replace(/(\d) *= *(\d)/g, '$1 - $2'));
  return words.map(({ x, y, text }) => ({ x, y, text: dashed(text) }));
}

/** Each page as words for the parsers and as a picture for the person checking them. */
export async function ocrPdf(file, pageCount, { seconds = LIMITS.ocrSeconds } = {}) {
  const pages = [];
  const images = [];
  // Without this, 8 pages x 3 programs x 90 seconds is 36 minutes of two programs at full speed.
  const deadline = Date.now() + seconds * 1000;
  const left = () => {
    const ms = deadline - Date.now();
    if (ms <= 0) throw new HttpError(422, 'took_too_long');
    return Math.min(ms, TIMEOUT_MS);
  };
  try {
    for (let page = 1; page <= pageCount; page += 1) {
      const one = ['-f', String(page), '-l', String(page)];
      // With no output name pdftoppm writes to its output, and "-" reads the PDF from its input.
      const sharp = await run('pdftoppm', [...one, '-r', String(DPI), '-gray', '-png', '-'], file, left());
      const tsv = await run('tesseract', ['stdin', 'stdout', '-l', 'por', '--psm', '4', 'tsv'], sharp, left());
      const view = await run('pdftoppm', [...one, '-r', String(VIEW_DPI), '-gray', '-jpeg', '-'], file, left());
      pages.push(wordsFromTsv(tsv.toString('utf8')));
      images.push(`data:image/jpeg;base64,${view.toString('base64')}`);
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // Missing program or missing Portuguese language data: both are fixed by installing.
    if (error.code === 'ENOENT' || /tesseract failed/.test(error.message)) throw new HttpError(501, 'ocr_unavailable');
    throw new HttpError(422, 'unreadable_pdf');
  }
  return { pages, images };
}
