# Gota — product brief

## What it does

1. Reads a blood-analysis PDF with a parser written for that lab, and produces JSON.
2. Shows what it read, so the user can check it before saving.
3. Keeps results for several people.
4. Keeps each lab's reference ranges separately, dated, and lets the user choose which to apply.
5. Shows one person's results in an HTML page, across labs.

## Constraints

- Parsers run without AI. They are documented so they can be written or adjusted by hand.
- Three lab layouts to start with.
- Real reports and results never enter this repository.

## How it is built

Parsers in `apps/parsers` (JavaScript, PDF.js), a Node server with Postgres in `apps/server`, and
plain web pages in `apps/web`, in Portuguese and English. Data is kept as described in
[storage-and-security.md](storage-and-security.md).

## Open questions

- Whether any future report is a scan, which would need OCR (the first three labs are not).
- Whether Gota grows to manage medication and prescriptions: see [medication.md](medication.md).
- Whether and when to have a phone app: see [mobile.md](mobile.md).
