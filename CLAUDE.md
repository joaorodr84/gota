# Gota

A web app that turns blood-analysis PDFs into structured data with per-lab parsers that run
**without AI**, and shows each person's results across labs. AI may be used to write a parser,
never to run one. See [docs/product-brief.md](docs/product-brief.md).

## Rules that must not be broken

- **This repository is public.** No lab report PDF, real result, name, ID number or date of birth
  in code, fixtures, docs, commit messages or screenshots. Test fixtures are invented.
- Real data lives only in `data/` (ignored by git) or outside the repository.
- A parser fails loudly: a line it cannot read or a unit it does not know is reported, never
  skipped or guessed.
- Every parser is explained well enough to be changed, or a new one written, by hand.
- A result is judged against its own report's reference range unless the user picks another, and
  the screen says which one is in use.
- Code and technical docs in English. Dates in Portuguese documents use the European form
  (e.g. 05 de dezembro de 2026), and the day always has two digits.

## Branch before you work

Create the branch before the first edit, not after. When a request will change
files here (code, tests, `TODO.md`, docs), the first action is
`git checkout -b <name>` off `develop`, so no work lands in the working tree
while `HEAD` is on `develop`.

- `<name>` is a plain `kebab-case-summary` of the change, prefixed with the
  task ID: `gota-2-lab-parser`.
- Already on a branch other than `develop` or `main`: stay on it, don't branch
  off a branch.
- Skip branching for read-only work: answering questions, reading code,
  running tests or the app, investigating a bug without fixing it.
- Don't ask permission — this rule *is* the standing authorization.

`develop` and `main` are the two long-lived branches. `develop` is where
everything in progress lands; `main` only moves on a release (see
"Releases" below). The `commit` agent
([.claude/agents/commit.md](.claude/agents/commit.md)) picks up from a feature
branch: commit → land on `develop` (fast-forward or squash) → delete the
branch.

## Releases

`main` tracks what's actually shipped; it changes only when we're cutting a
new version, never as a side effect of closing an ordinary task. To release:

1. Bump the `VERSION` file if this version hasn't already been bumped on `develop`.
2. Fast-forward `main` to `develop` (`git checkout main && git merge --ff-only
   develop`) and push it. If `main` can't fast-forward, stop and ask — don't
   force or rebase `main` to make it fit.
3. Tag the release (`vX.Y.Z`, matching `VERSION`) and push the tag.
4. `develop` keeps going unchanged; it's never reset or rebased onto `main`.

This is a deliberate, owner-requested action ("release", "ship", "cut
version X") — unlike the rest of this file, it is not standing authorization
to merge to `main` on your own judgment.

## Hotfixes

A hotfix is an urgent fix to code that's already shipped — the one case where work branches off
`main` instead of `develop`, because waiting for everything else on
`develop` to also ship isn't acceptable.

- Branch name starts with `hotfix-`, not just the task ID, so it's
  unmistakable at a glance: `hotfix-12-wrong-decimal`.
- Cut from `main`, fixed, then landed on **both** `main` (with a patch
  version bump — the `VERSION` file — and a `vX.Y.Z` tag, same as a release) and `develop` (so the
  fix survives the next regular release) — never just one side.
- Reserved for genuinely urgent fixes. Anything that can wait for the normal
  cycle goes through `develop` like everything else in "Branch before you
  work" above.

## Task completion workflow

1. **Make code changes** and commit them, with the task ID in the subject.
2. **Do bookkeeping in the same commit** — move the task to Done in
   `TASKS.md` (status `done`, today's date) and delete its `TODO.md` entry.
3. **Then provide the summary** — the task is finished only when that commit
   exists.

## Task IDs

Every task carries an ID `GOTA-<n>`, registered in [TASKS.md](TASKS.md),
which holds the next free number at the top — take it and increment it in the
same commit that uses it.

**Claim the ID when the task is written down, not when it ships.** A new
`TODO.md` entry gets one immediately; the commit that closes it reuses that
same ID. One ID per *task*.

- Commit subject: `feat: Add the parser for the first lab (GOTA-2)`.
- Branch name: `gota-2-lab-parser`.
- Bookkeeping (typo fixes, formatting, `TODO.md` tidying) may go unnumbered.
- Never renumber, never reuse, never rewrite an ID into an existing commit.

If `TASKS.md` and history disagree, history wins:

```sh
git log --oneline | grep -oE 'GOTA-[0-9]+' | sort -t- -k2 -n | tail -1
```

## Commit messages

Gota follows [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):

```text
<type>[optional scope][!]: <description> (GOTA-<n>)

[body]

[footers]
```

- **Type** is required and lowercase. `feat` and `fix` first; `docs`,
  `refactor`, `perf`, `test`, `build`, `ci`, `chore` for changes that ship no
  behaviour.
- **Scope** names the area of the code (`feat(parsers):`), never the task. Leave
  it off when the change is broad.
- **Description**: plain-language imperative, capitalised, no trailing full stop.
- **Body** says what was wrong or missing, why this approach, what was rejected,
  and how it was verified. Not a one-line commit.
- `Co-Authored-By:` is a footer like any other.

## Tests

Every parser has tests against synthetic fixtures. A bug fix gets the test that would have caught
it. The `test-runner` agent runs the checks.

## Comments

Comments record *why*, name the rejected alternative and carry the numbers behind a decision.

## Where decisions live

Commit bodies and code comments. `TODO.md` says what is planned, `TASKS.md` which ID names it,
`CHANGELOG.md` what shipped, and `HISTORY.md` the engineering story.
