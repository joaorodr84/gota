# Gota TODO

The active backlog. Every item carries a `GOTA-<n>` ID registered in [TASKS.md](TASKS.md). An item
leaves this file in the commit that closes it.

## Priorities

Every item has a `[P1]`–`[P4]` tag, assigned when it is added. **P1** do next · **P2** queued ·
**P3** wanted, not urgent · **P4** parked.

## Backlog

- **GOTA-47 · [P4]** Fill in a medicine from Infarmed's database instead of typing it. Parked until its price and terms of use are confirmed in writing with Infarmed; a draft request is in [docs/infarmed-request.md](docs/infarmed-request.md), for the owner to send.
- **GOTA-56 · [P4]** Installable web app over HTTPS. Needs a public HTTPS address, so it waits for the owner to host Gota (the code for it is done; see "To host it" in [docs/hosting-plan.md](docs/hosting-plan.md)). See [docs/mobile.md](docs/mobile.md).
- **GOTA-57 · [P4]** Parked until the installable web app (GOTA-56) proves not enough. See [docs/mobile.md](docs/mobile.md).
- **GOTA-58 · [P2]** In the workbook import preview, ask how often each medicine with no time of day is taken. Today they all come in as S.O.S., which is wrong for a weekly one and leaves it out of the forecast.
- **GOTA-60 · [P2]** One To do page across all people, so nobody has to switch person to find that something is due.
- **GOTA-61 · [P3]** One PDF with the medication table, the latest out-of-range results with their trend, and the prescriptions about to end.
- **GOTA-62 · [P3]** Store the scan, encrypted like other reports, so a value can be checked again later.
- **GOTA-63 · [P3]** Straighten and clean the image before OCR, read the reference column a second time, and put a mark on the page where each value was read.
- **GOTA-64 · [P3]** On adding a guide, list medicines that are new, missing, or have a different strength or name from the saved list. It lists differences only and judges none.

## Hosting

Hosting is **prepared and parked** (decided 16 December 2026): nothing is deployed and no host is chosen, and the development version is what is used. Every hosting task (GOTA-59, 68 to 87) is done in code and docs; what is left is the owner's own steps, listed under "To host it" in [docs/hosting-plan.md](docs/hosting-plan.md). Nothing is deployed until those are done and the review of GOTA-87 is repeated on staging.

