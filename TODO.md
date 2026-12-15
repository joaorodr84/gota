# Gota TODO

The active backlog. Every item carries a `GOTA-<n>` ID registered in [TASKS.md](TASKS.md). An item
leaves this file in the commit that closes it.

## Priorities

Every item has a `[P1]`–`[P4]` tag, assigned when it is added. **P1** do next · **P2** queued ·
**P3** wanted, not urgent · **P4** parked.

## Backlog

- **GOTA-35 · [P2]** Default person. A "Make default" button on each person of the People page, with the current default marked. The app opens on that person; the header picker still switches without changing the default. Saved in the account. With no default, or when the default person is deleted, it opens on the first by name, as today.
- **GOTA-32 · [P3]** Make the comparison easier to reach, read on a phone and print:
  - A layout for narrow screens, where a value and its unit now break over two lines.
  - A "What changed since the previous report" link in the report list.
  - The two compared dates highlighted in an opened test's chart and history.
  - The time between the two reports.
  - A print style, to take a comparison to an appointment.
- **GOTA-39 · [P3]** Read prescription guides, as [docs/prescription-guide.md](docs/prescription-guide.md) describes: a parser with invented fixtures, then saving each person's guides and listing their medicines. The access code, option code and QR codes are never read or exported. More sample guides are needed to settle the spec's unknowns.
- **GOTA-24 · [P3]** Read scanned reports (images with no text): a Unilabs report and a LABETO one have no text layer. Needs OCR, and every value confirmed by hand before saving.
