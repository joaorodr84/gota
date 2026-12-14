// Usage: node cli.js report.pdf [more.pdf]   (JSON to the screen)
//        node cli.js --words report.pdf      (positioned words, for writing a parser)
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPages, parseReport } from './src/index.js';
import { toLines } from './src/engine.js';

const args = process.argv.slice(2);
const showWords = args[0] === '--words';
const files = showWords ? args.slice(1) : args;
if (files.length === 0) {
  console.error('Usage: node cli.js [--words] report.pdf [more.pdf]');
  process.exit(2);
}

const reports = [];
for (const file of files) {
  const pages = await extractPages(pdfjs, new Uint8Array(await readFile(file)));
  if (showWords) {
    pages.forEach((words, i) => {
      console.log(`-- ${file}, page ${i + 1}`);
      for (const line of toLines(words)) {
        console.log(line.y, line.words.map((w) => `${w.x}:${w.text}`).join(' | '));
      }
    });
  } else {
    reports.push(parseReport(pages));
  }
}
if (!showWords) {
  console.log(JSON.stringify(reports, null, 2));
  if (reports.some((r) => r.warnings.length > 0)) process.exitCode = 1;
}
