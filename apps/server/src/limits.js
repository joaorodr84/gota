// Every limit in one place, with the number and the reason. A hosted server is reached by people
// and programs that are not the owner, so each of these stops one request from using up the machine.
// Each has a test (test/limits.test.js). The numbers are for a household: the largest real report is
// a few pages and 1 MB, and nobody else is waiting while one is read.
import { HttpError } from './http.js';

const MIB = 1024 * 1024;

export const LIMITS = {
  /** A JSON body of an ordinary request: the longest is a prescription with its items. */
  jsonBytes: 100_000,
  /** A PDF, a scan or a workbook. A phone photo scanned to PDF is 2 to 6 MB. */
  fileBytes: 10 * MIB,
  /** A report data file, or the preview of a workbook sent back to be saved. */
  importBytes: 2 * MIB,
  /** All the XML a workbook may unpack to. A real one is under 1 MB; a zip bomb is not. */
  workbookUnpackedBytes: 40 * MIB,
  /** Pages of text a PDF may have before it is read. The longest real report is under 10. */
  pdfPages: 40,
  /** The request line and headers together. Node's own default, written down so it stays. */
  headerBytes: 16 * 1024,
  /** Time to send the headers. A client that dribbles them holds a connection for nothing. */
  headersSeconds: 15,
  /** Time to send the whole request, a 10 MB file from a phone on a slow line included. */
  requestSeconds: 120,
  /** Time to read the text of a PDF and parse it. Real ones take under 2 seconds. */
  parseSeconds: 20,
  /** Time for the whole OCR of one scan, up to 8 pages. A page takes 5 to 15 seconds. */
  ocrSeconds: 150,
  /** PDFs and workbooks read at once. The rest are told to try again, not queued. */
  parsesAtOnce: 2,
  /** Scans read at once: each one runs two programs flat out for up to 2.5 minutes. */
  ocrAtOnce: 1,
  /** Connections open at once. Far more than a household, far fewer than the machine can hold. */
  connections: 200,
};

export function applyServerLimits(server, limits = LIMITS) {
  server.headersTimeout = limits.headersSeconds * 1000;
  server.requestTimeout = limits.requestSeconds * 1000;
  server.maxConnections = limits.connections;
}

/** Runs `work` only if fewer than `max` are running; otherwise refuses at once with 503. */
export function createGate(max) {
  let running = 0;
  return {
    get running() {
      return running;
    },
    async run(work) {
      if (running >= max) throw new HttpError(503, 'busy', undefined, { 'retry-after': '10' });
      running += 1;
      try {
        return await work();
      } finally {
        running -= 1;
      }
    },
  };
}

export const parseGate = createGate(LIMITS.parsesAtOnce);
export const ocrGate = createGate(LIMITS.ocrAtOnce);

/** The result of `promise`, or 422 'took_too_long' if it is not there in `seconds`. */
export async function withTimeout(promise, seconds) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new HttpError(422, 'took_too_long')), seconds * 1000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the text of a PDF inside the gate, the page limit and the time limit. */
export function readPdfPages(extractPages, pdfjs, data) {
  return parseGate.run(() =>
    withTimeout(extractPages(pdfjs, data, { maxPages: LIMITS.pdfPages }), LIMITS.parseSeconds),
  );
}
