# Gota TODO

The active backlog. Every item carries a `GOTA-<n>` ID registered in [TASKS.md](TASKS.md). An item
leaves this file in the commit that closes it.

## Priorities

Every item has a `[P1]`–`[P4]` tag, assigned when it is added. **P1** do next · **P2** queued ·
**P3** wanted, not urgent · **P4** parked.

## Backlog

- **GOTA-47 · [P4]** Fill in a medicine from Infarmed's database instead of typing it. Parked until its price and terms of use are confirmed in writing with Infarmed; a draft request is in [docs/infarmed-request.md](docs/infarmed-request.md), for the owner to send.
- **GOTA-56 · [P3]** Installable web app over HTTPS. First decide where the server runs. See [docs/mobile.md](docs/mobile.md). Needs GOTA-55.
- **GOTA-57 · [P4]** Parked until the installable web app (GOTA-56) proves not enough. See [docs/mobile.md](docs/mobile.md).
- **GOTA-58 · [P2]** In the workbook import preview, ask how often each medicine with no time of day is taken. Today they all come in as S.O.S., which is wrong for a weekly one and leaves it out of the forecast.
- **GOTA-59 · [P2]** `npm run backup` and `npm run restore`: the database in one encrypted file, with a restore that is tested. Today it takes three Docker commands, and the data now includes medication.
- **GOTA-60 · [P2]** One To do page across all people, so nobody has to switch person to find that something is due.
- **GOTA-61 · [P3]** One PDF with the medication table, the latest out-of-range results with their trend, and the prescriptions about to end.
- **GOTA-62 · [P3]** Store the scan, encrypted like other reports, so a value can be checked again later.
- **GOTA-63 · [P3]** Straighten and clean the image before OCR, read the reference column a second time, and put a mark on the page where each value was read.
- **GOTA-64 · [P3]** On adding a guide, list medicines that are new, missing, or have a different strength or name from the saved list. It lists differences only and judges none.
- **GOTA-65 · [P3]** Let the whole app use a wider screen. Today the page stops at 68rem, which leaves wide margins on a large monitor and cramps the results and medication tables.
- **GOTA-66 · [P2]** Move a person's medication to another person, for when a spreadsheet or guide was imported into the wrong one. Show what will move, ask to confirm, and move prescriptions, medicines and their history together, never half of them.
