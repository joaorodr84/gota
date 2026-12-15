# Gota TODO

The active backlog. Every item carries a `GOTA-<n>` ID registered in [TASKS.md](TASKS.md). An item
leaves this file in the commit that closes it.

## Priorities

Every item has a `[P1]`–`[P4]` tag, assigned when it is added. **P1** do next · **P2** queued ·
**P3** wanted, not urgent · **P4** parked.

## Backlog

- **GOTA-24 · [P3]** Read scanned reports (images with no text): a Unilabs report and a LABETO one have no text layer. Needs OCR, and every value confirmed by hand before saving.
- **GOTA-27 · [P2]** Show one specific report on the results page. Pick it with a selector on the results page (latest of everything, or one report by date and lab) or with a link from its row in the report list. Values are judged by the page's reference choice, as today.
- **GOTA-28 · [P2]** Compare two of a person's reports on the results page. List every test found in either, with a dash where a report lacks it. Both sides follow the page's reference choice. The reference selector is already labelled "Compare with", so it needs new wording to keep the two apart.
- **GOTA-29 · [P2]** Settings page with a theme choice and the language choice (moved there). Three themes: the current Gota one (the default, still following the device) and Dark and Light from the palettes of the [themes repo](https://github.com/joaorodr84/themes). The theme is saved in the account; the sign-in screen uses Gota.
