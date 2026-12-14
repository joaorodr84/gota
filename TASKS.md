# Gota task ledger

Every task carries an ID of the form `GOTA-<n>`. IDs are assigned once, never reused, and never
renumbered.

**Next ID to assign: `GOTA-11`**

If this file and history ever disagree, history wins:

```sh
git log --oneline | grep -oE 'GOTA-[0-9]+' | sort -t- -k2 -n | tail -1
```

## Open

| ID | Pri | Task | Status | Commit |
| --- | --- | --- | --- | --- |
| GOTA-5 | P2 | Storage for people, results and per-lab dated references | open | — |
| GOTA-6 | P2 | Results page for one person across labs | open | — |
| GOTA-7 | P2 | Choose which reference ranges to apply | open | — |

## Done

| ID | Pri | Task | Status | Date | Commit |
| --- | --- | --- | --- | --- | --- |
| GOTA-10 | P2 | Propose how to store and secure people's results | done | 2026-12-14 | — |
| GOTA-8 | P2 | Guide to tweaking a parser or writing a new one by hand | done | 2026-12-14 | — |
| GOTA-9 | P1 | Parser for Affidea, with synthetic fixtures | done | 2026-12-14 | — |
| GOTA-3 | P1 | Parser for TEST IT Lab, with synthetic fixtures | done | 2026-12-14 | — |
| GOTA-2 | P1 | Parser for LABETO, with synthetic fixtures | done | 2026-12-14 | — |
| GOTA-4 | P1 | Common test catalogue and shared parsing engine | done | 2026-12-14 | — |
| GOTA-1 | P1 | Set up the repository: rules, agents and records | done | 2026-12-14 | — |
