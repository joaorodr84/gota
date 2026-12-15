# Scanned reports

A scan is a picture of a page: the PDF has no text for the parsers to read. Gota reads it with
OCR on the machine it runs on, and then **you** confirm every value before it is saved.

## What the server needs

Two programs, with Tesseract's Portuguese language data:

| System | Install |
| --- | --- |
| Debian, Ubuntu | `sudo apt install poppler-utils tesseract-ocr tesseract-ocr-por` |
| macOS | `brew install poppler tesseract tesseract-lang` |
| Windows | Install Poppler and Tesseract (with "Portuguese"), and add both to `PATH` |

Without them everything else works, and the "Read with OCR" button says what is missing.

## How it works

1. Adding a PDF with no text offers **Read with OCR** (at most 8 pages).
2. `apps/server/src/scan.js` turns each page into an image at 300 dpi and runs Tesseract on it.
   Both work through pipes: nothing is written to disk or sent anywhere.
3. The words and their positions go to the same parsers as a normal PDF, with `scanned: true`,
   which lets a report be read from its first section when OCR loses the table header.
4. The screen shows the pages beside a form. What was read is filled in; missing values are added
   by hand. A lab with no parser gets the pictures and an empty form.
5. Each row has to be ticked. A changed row loses its tick.
6. It is saved through the [report data file](report-data.md) import, marked *read from a scan*.

## What to expect

OCR on the reports tried so far found **only some** of the values, and misread some digits of
reference limits. It saves typing; it does not replace looking. A straight, sharp scan at 300 dpi
or more helps most.

The scanned PDF itself is not kept, only the values.

## Changing it by hand

- Words merge into one cell when closer than `WORD_GAP` (5 points). Raise it if a test name
  arrives in pieces, lower it if two columns run together.
- `--psm 4` tells Tesseract the page is one column of lines of different sizes. `--psm 6` is the
  one to try if whole lines are missing.
- A parser needs no changes to read scans unless its `sections` patterns do not match what OCR
  sees.
