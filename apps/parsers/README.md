# Gota parsers

Turns a blood or urine report into JSON. No AI, no network: the same PDF always gives the same
output.

```sh
npm install          # once, anywhere in the repository
npm test
node cli.js path/to/report.pdf            # JSON; exit code 1 if anything was not understood
node cli.js --words path/to/report.pdf    # every word with its position
```

Keep real reports outside the repository (or in the ignored `data/` folder). It is public.

## How it works

1. `src/pdf.js` reads each page as words with an `x` (from the left) and `y` (from the top).
2. `src/index.js` picks the lab whose `detect` matches the text. None or several is an error.
3. `src/engine.js` groups words into lines (words within 4 points of height), skips everything
   above the table header and below `footerY`, then splits each line into columns by `x`.
4. The name column is matched against the lab's `tests`; the printed unit is converted to the one
   in `src/catalog.js`; the reference is parsed; `flag` compares the two.

It only reads PDFs with selectable text. A scan or photo would need OCR first.

## What is in a lab file (`src/labs/`)

| Field | Meaning |
| --- | --- |
| `id`, `name` | How the lab is identified |
| `detect(text)` | Is this report from this lab? |
| `columns` | `[from, to]` in `x` for `name`, `result`, `unit`, `reference`. Anything else is not read |
| `tableHeader` | A word of the header row; results start below it |
| `footerY` | Lines at or below this height are footer |
| `sections` | Headings that switch between blood and urine |
| `tests` | `[printed name, catalogue id]`. A name matches the start of the name column |
| `notes` | Lines kept as remarks |
| `ignore` | Lines that are not results |
| `referenceLines` | A limit printed on its own line, and the test it belongs to |
| `differentialUnit` | Count unit when the lab only prints `%` |
| `secondUnitLines` | Each result is followed by the same value in another unit |
| `lineTolerance` | How far apart (points) words of one line may be; 4 unless given |
| `lostExponent` | Read `x10/L` as the count unit of the test, for PDFs that lose the power |
| `blankUnits` | Text in the unit column that means "no unit" |
| `resultHeadings` | A heading that names the test of the "Resultado" line under it |
| `repeatedSection` | A section that reprints results: identical ones are read once |
| `dualUnits` | Tests printing two values on one line (per field and per µL) |
| `riskAbove` | Wording that makes "> x" the bad side |
| `report(text, firstPage)` | Date, report number, doctor and patient |

## Fixing a parser

Run the CLI and read `warnings`, then compare with `--words`.

| Symptom | Fix |
| --- | --- |
| `unread line "..."` | A new test: add it to `tests` (and to the catalogue if new). Not a result: add a pattern to `ignore` or `notes` |
| `name found but no result` | The result column moved: widen or shift `columns.result` |
| `unit "..." cannot be converted` | Add the unit to `UNITS` in `src/catalog.js`, after checking the factor |
| `table header not found` | Update `tableHeader` |
| `Unknown lab` | Update `detect` |
| Tests missing with no warning | Check `footerY` and `tableHeader`: lines outside them are not read |

Add a test with **invented** values for every fix.

## Writing a parser for a new lab

1. Run `node cli.js --words report.pdf`.
2. Copy the closest file in `src/labs/`. Set `detect`, `tableHeader` and `footerY`.
3. Read the `x` of names, results, units and references off the output and set `columns`.
4. List the printed names in `tests`.
5. Add the file to `LABS` in `src/index.js`.
6. Run it until there are no warnings, then compare **every value** with the PDF.
7. Write a test in `test/` using invented values.

## Limits

- A scanned or photographed report has no text to read. Ask the lab for the original PDF.

- No warning does not prove the output is right. Check the first reports of any new layout by hand.
- Limits are treated as inclusive: a result of 100 against "< 100" counts as normal.
- A lab's "previous results" column is deliberately not read.
