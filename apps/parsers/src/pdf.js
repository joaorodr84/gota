// Turns a PDF into pages of positioned words: the only input the parsers see.
// PDF.js is passed in, so the same code runs in Node and in the browser.

export async function extractPages(pdfjs, data) {
  const task = pdfjs.getDocument({ data, verbosity: 0 });
  const doc = await task.promise;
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
  await task.destroy();
  return pages;
}
