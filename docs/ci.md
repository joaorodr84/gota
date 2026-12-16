# Continuous integration

[.github/workflows/ci.yml](../.github/workflows/ci.yml) runs on every push and pull request.

| Job | What it checks |
| --- | --- |
| No real data is tracked | No PDF, database dump, backup file, `.env` or `data/`, `user-data/`, `backups/` path is in git. This repository is public |
| npm test | `npm ci`, then `npm test` against a Postgres made for the run, and a check that no test at all was skipped (a skipped test looks like a pass) |
| The image builds and answers /health | `docker compose config` on the production file, `docker build`, no root user and no secret or data file in the image, Poppler and tesseract with Portuguese inside, then the image started against a real database must answer 200 on `/health` and 421 for a wrong Host |

Everything in CI is invented: the database is empty, the key is a made-up string, nothing real is
uploaded, and the workflow has read-only access to the repository.

## Make a failing check block a merge to main

A workflow cannot do this by itself. In the repository settings, turn on a branch protection rule
for `main` and require these three checks, by name: **No real data is tracked**, **npm test**, and
**The image builds and answers /health**. Only a release moves `main` (see [CLAUDE.md](../CLAUDE.md)),
and it is a fast-forward from `develop`, so protecting `main` costs nothing in ordinary work.

## Not done here

- Actions are pinned to a commit (with the version in a comment), and the base image to a version and digest; Dependabot proposes the updates ([updates.md](updates.md)).
- The image is built but not published. Deploying it is `scripts/deploy.mjs` or the platform ([deploy.md](deploy.md)).
- Written without being able to run it: Docker and GitHub Actions are not on the development
  machine. The first run on GitHub is the real test; read it, and fix the workflow, not the tests.
