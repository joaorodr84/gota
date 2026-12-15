// Turns a PDF into pages of positioned words: the only input the parsers see.
// PDF.js is passed in, so the same code runs in Node and in the browser.

export async function extractPages(pdfjs, data, { maxPages = Infinity } = {}) {
  const task = pdfjs.getDocument({ data, verbosity: 0 });
  try {
    return await readPages(task, maxPages);
  } finally {
    // Also when it throws or is given up on: a PDF that is refused must not stay in memory.
    await task.destroy();
  }
}

async function readPages(task, maxPages) {
  const doc = await task.promise;
  // Before any page is read: a PDF of ten thousand empty pages is small and slow.
  if (doc.numPages > maxPages) throw new Error(`The PDF has ${doc.numPages} pages (at most ${maxPages}).`);
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const { height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    pages.push(
      content.items
        .filter((item) => item.str.trim())
        // PDF y grows upwards; flipping it makes y read like a page, top to bottom.
        .map((item) => ({
          x: Math.round(item.transform[4]),
          y: Math.round(height - item.transform[5]),
          text: item.str.trim(),
        })),
    );
  }
  return pages;
}
