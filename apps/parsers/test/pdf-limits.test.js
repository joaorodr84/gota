import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractPages } from '../src/pdf.js';

// A stand-in for PDF.js that counts how it is used.
const fakePdfjs = (numPages, { fail = false } = {}) => {
  const log = { opened: 0, destroyed: 0, pagesRead: 0 };
  return {
    log,
    getDocument: () => ({
      promise: Promise.resolve({
        numPages,
        getPage: async () => {
          log.pagesRead += 1;
          if (fail) throw new Error('broken page');
          return { getViewport: () => ({ height: 100 }), getTextContent: async () => ({ items: [] }) };
        },
      }),
      destroy: async () => {
        log.destroyed += 1;
      },
    }),
  };
};

test('a PDF with more pages than allowed is refused before any page is read, and released', async () => {
  const pdfjs = fakePdfjs(10_000);
  await assert.rejects(extractPages(pdfjs, new Uint8Array(), { maxPages: 40 }), /10000 pages \(at most 40\)/);
  assert.deepEqual(pdfjs.log, { opened: 0, destroyed: 1, pagesRead: 0 });
});

test('with no limit given every page is read, as the browser does', async () => {
  const pdfjs = fakePdfjs(3);
  assert.equal((await extractPages(pdfjs, new Uint8Array())).length, 3);
  assert.equal(pdfjs.log.destroyed, 1);
});

test('a page that fails still releases the document', async () => {
  const pdfjs = fakePdfjs(2, { fail: true });
  await assert.rejects(extractPages(pdfjs, new Uint8Array(), { maxPages: 40 }), /broken page/);
  assert.equal(pdfjs.log.destroyed, 1);
});
