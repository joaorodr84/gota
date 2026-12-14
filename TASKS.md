# Gota task ledger

Every task carries an ID of the form `GOTA-<n>`. IDs are assigned once, never reused, and never
renumbered.

**Next ID to assign: `GOTA-9`**

If this file and history ever disagree, history wins:

```sh
git log --oneline | grep -oE 'GOTA-[0-9]+' | sort -t- -k2 -n | tail -1
```

## Open

| ID | Pri | Task | Status | Commit |
| --- | --- | --- | --- | --- |
| GOTA-2 | P1 | Parser for the first lab, with synthetic fixtures (needs sample reports) | open | — |
| GOTA-3 | P1 | Parser for the second lab, with synthetic fixtures (needs sample reports) | open | — |
| GOTA-4 | P1 | Common test catalogue: one ID per test, with each lab's names and units | open | — |
| GOTA-5 | P2 | Storage for people, results and per-lab dated references | open | — |
| GOTA-6 | P2 | Results page for one person across labs | open | — |
| GOTA-7 | P2 | Choose which reference ranges to apply | open | — |
| GOTA-8 | P2 | Guide to tweaking a parser or writing a new one by hand | open | — |

## Done

| ID | Pri | Task | Status | Date | Commit |
| --- | --- | --- | --- | --- | --- |
| GOTA-1 | P1 | Set up the repository: rules, agents and records | done | 2026-12-14 | — |
