# Report data JSON

One file holds one person's results, report by report. The model is
[report-data.schema.json](report-data.schema.json) and
[report-data.example.json](report-data.example.json) is an example with invented values. Real
files belong in `user-data/`, which git ignores.

This is not what the app's "export data" button downloads. That export is flat database rows
(`person`, `reports`, `results`, `references`).

## Top level

| Field | Meaning |
| --- | --- |
| `person` | `name`, `birthDate`, `beneficiaryNumber` |
| `reports` | One entry per report |
| `earlierResults` | Optional. Older values that are known only because a later report prints them |

Dates are written `YYYY-MM-DD`.

## A report

| Field | Meaning |
| --- | --- |
| `lab` | Lab id in lower case, such as `labeto` or `testit` |
| `collectedOn` | Date the sample was taken |
| `reportNumber` | The lab's number, kept as text |
| `requestedBy` | Who asked for the tests |
| `source` | Optional. `PDF text` or `read from a scan` |
| `results` | The results |
| `notes` | Remarks printed on the report, as printed |

## A result

| Field | Meaning |
| --- | --- |
| `test` | Id from the [test catalogue](../apps/parsers/src/catalog.js), the same for every lab |
| `specimen` | `blood` or `urine` |
| `value` | A number, or text such as `Negativo` |
| `comparator` | `<` or `>` when the lab prints a bound instead of a value, otherwise `null` |
| `unit` | The unit `value` is in, or `null` |
| `reference` | `{ "low", "high" }` from that report, either side `null` when open. `null` without a range |
| `flag` | `low`, `normal`, `high`, or `null` when it cannot be judged |
| `printed` | `value` and `unit` exactly as on the report, the value with its decimal comma |
| `alternate` | Optional. The same measurement in a second unit, with its own `reference` |

## Importing into the app

A scanned PDF can also be read inside the app: see [scans.md](scans.md).

On the Add page, drop the file or choose it. The app shows every value, and saves once you confirm
you checked them against the original report. This is how a scanned report gets in: read it
outside the app, write it in this format, check it.

- Nothing is saved if the file does not follow the format. `lab` must be one of `labeto`,
  `testit`, `affidea`, `chau` or `unilabs`, and a numeric value must be in the unit the
  [test catalogue](../apps/parsers/src/catalog.js) stores.
- A value that differs from its `printed` text, a `flag` that differs from what the value and
  range give, and a test listed twice are warnings, to check in the original.
- Urine density written as 1.015 is stored as 1015.
- A report already saved for that person (same lab, date and number) is left out.
- `earlierResults` are shown and saved too. They take the lab of the earliest report in the file
  whose date is in `takenFrom`, and are marked as printed by a later report. A value is left out
  when that test is already saved for that date, and adding the report of that date replaces it.
- An imported report has no PDF to download.

## Earlier results

Each entry has the `collectedOn` of the old sample, `takenFrom` (the collection dates of the
reports that print it) and `results`. These results have no range, so `reference` and `flag` are
`null`, and they carry no `alternate`.
