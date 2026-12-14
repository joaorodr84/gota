# Gota — product brief

## What it does

1. Reads a blood-analysis PDF with a parser written for that lab, and produces JSON.
2. Shows what it read, so the user can check it before saving.
3. Keeps results for several people.
4. Keeps each lab's reference ranges separately, dated, and lets the user choose which to apply.
5. Shows one person's results in an HTML page, across labs.

## Constraints

- Parsers run without AI. They are documented so they can be written or adjusted by hand.
- Two lab layouts to start with.
- Real reports and results never enter this repository.

## Open questions

- Stack. Proposed: everything in the browser (PDF.js), data kept in local files.
- Interface language.
- Whether any report is a scan, which would need OCR.
