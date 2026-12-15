# Gota TODO

The active backlog. Every item carries a `GOTA-<n>` ID registered in [TASKS.md](TASKS.md). An item
leaves this file in the commit that closes it.

## Priorities

Every item has a `[P1]`–`[P4]` tag, assigned when it is added. **P1** do next · **P2** queued ·
**P3** wanted, not urgent · **P4** parked.

## Backlog

- **GOTA-35 · [P2]** Default person. A "Make default" button on each person of the People page, with the current default marked. The app opens on that person; the header picker still switches without changing the default. Saved in the account. With no default, or when the default person is deleted, it opens on the first by name, as today.
- **GOTA-41 · [P2]** Decide how medication data is protected in the database, before any is stored. A medicine list can reveal a diagnosis. Say which columns are encrypted, what the export includes, and write it in [docs/storage-and-security.md](docs/storage-and-security.md).
- **GOTA-39 · [P2]** Read prescription guides, as [docs/prescription-guide.md](docs/prescription-guide.md) describes: a parser with invented fixtures, then saving each person's guides and listing their medicines. The access code, option code and QR codes are never read or exported. This comes before typed entry, and saving needs GOTA-41. More sample guides are needed to settle the spec's unknowns.
- **GOTA-42 · [P2]** Medicines per person: taken from a saved guide (GOTA-39) or typed in by hand. Name, strength, units per package, daily amount confirmed by the user, and units at home. Follows [docs/medication.md](docs/medication.md); needs GOTA-41 and GOTA-39.
- **GOTA-43 · [P2]** Prescriptions per medicine: packages prescribed and validity. Shows what is left and what would expire uncollected. Needs GOTA-42.
- **GOTA-48 · [P2]** Record each pharmacy visit: date and packages collected, in as few taps as possible, correctable afterwards. The packages left and the forecast follow from it. Needs GOTA-43.
- **GOTA-44 · [P2]** A page per person that lists what needs doing, soonest first: go to the pharmacy, ask for a new prescription, or a prescription about to expire. Days of warning are a setting. Every date shows the numbers behind it. Needs GOTA-43 and GOTA-48.
- **GOTA-45 · [P2]** Export the forecast dates as a calendar file (.ics). Entries do not name the medicine unless the user asks. This is the reminder for now. Needs GOTA-44.
- **GOTA-32 · [P3]** Make the comparison easier to reach, read on a phone and print:
  - A layout for narrow screens, where a value and its unit now break over two lines.
  - A "What changed since the previous report" link in the report list.
  - The two compared dates highlighted in an opened test's chart and history.
  - The time between the two reports.
  - A print style, to take a comparison to an appointment.
- **GOTA-24 · [P3]** Read scanned reports (images with no text): a Unilabs report and a LABETO one have no text layer. Needs OCR, and every value confirmed by hand before saving.
- **GOTA-46 · [P3]** Mark when a medicine started, stopped or changed on the blood result charts, to see results before and after. It only shows dates and draws no conclusion. Needs GOTA-42.
- **GOTA-47 · [P4]** Fill in a medicine from Infarmed's database instead of typing it. Parked until its price and terms of use are confirmed in writing with Infarmed.
- **GOTA-49 · [P4]** Email or phone alerts for the forecast dates. Parked: the calendar export (GOTA-45) is enough for now, and alerts need Gota running on a machine that is always on.
