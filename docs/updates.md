# Keeping it up to date (GOTA-86)

The server holds health data and is on the internet, so a known hole in something it uses is a
risk with a clock on it. This page is the rule for how fast it is closed, and what does the
looking.

## What looks, and when

| What | How | When |
| --- | --- | --- |
| Dependencies the server ships with | `npm audit --omit=dev --audit-level=high` in [security.yml](../.github/workflows/security.yml) | Every Monday, and by hand from the Actions tab |
| The image (Debian packages, Node, the OCR and PDF tools in it) | Trivy on a fresh build, high and critical findings **that have a fix** | Every Monday, same workflow |
| New versions of npm packages, the base image and the GitHub actions | Dependabot opens a pull request ([dependabot.yml](../.github/dependabot.yml)); minor and patch npm bumps come grouped | Every Monday |
| The tests | CI on every push and pull request ([ci.md](ci.md)) | Every push |

A failed scheduled run emails whoever last edited the schedule. Nothing is merged by itself: the
owner reads the pull request, CI runs on it, staging deploys it ([staging.md](staging.md)), and
then it is released like anything else ([deploy.md](deploy.md)).

## How fast a finding is fixed

From the moment it is seen, not from when it was published.

| Finding | Fix within | Because |
| --- | --- | --- |
| **Critical**, or high and reachable by a stranger (a request, an upload, a PDF) | **2 days**; until then consider taking the server down if it is being exploited | The server is on the internet and holds health data |
| **High**, not reachable from outside (a build tool, a code path the app never calls) | **7 days** | Real, but needs something else to go wrong first |
| **Medium** | The next ordinary release, within **30 days** | |
| **Low**, or **no fix exists yet** | Looked at again every week; a finding with no fix is written next to the dependency it concerns, with what was done to avoid it, until one exists | |

If a fix cannot be taken in time (it needs a major upgrade that breaks something), say so in the
commit or in `HISTORY.md` with the date by which it will be, and what covers the gap. A fix that
needs a change of data is a migration like any other ([deploy.md](deploy.md)).

A finding that may mean data was already exposed is not only an update: go to the breach
procedure in [privacy.md](privacy.md), section 7.

## The base image

`Dockerfile` pins `node:<exact version>-bookworm-slim@sha256:<digest>`.

- **Version**, so a reader sees what runs and the update is a visible change in a pull request.
- **Digest**, so a rebuild is the same bytes even if the tag is moved. A floating tag would pick up
  a new Node on any rebuild with nobody having looked at it.
- The line is Node 22 (the one the project is tested on) on Debian 12. Dependabot proposes the next
  22.x tag and digest. **Moving to a new Node major, or a new Debian, is its own task:** the
  tests, the OCR and PDF programs, and the staging run are the check, never only a green CI.
- Debian security fixes arrive with a new tag of the same line, not inside a running image, so
  "the image is old" is the finding Trivy reports and a tag bump is the fix. Rebuild and redeploy
  even when no code changed, at least monthly, to take the fixes the tag already carries.

## The actions

Every `uses:` in `.github/workflows` is a full commit hash with the version in a comment, because a
tag can be moved and the workflows hold deploy and backup keys. `apps/server/test/ci.test.js` fails
if one is not. Dependabot bumps the hash and the comment together.

## Not done, and not verified

- None of this has run on GitHub yet: Dockerfile, workflows and Dependabot were written without
  being able to run Docker or Actions here. The first Monday run, or a manual run of the Security
  workflow, is the test; read it and fix the workflow, not the rule.
- Trivy's and `npm audit`'s databases decide what they can see. They do not see a mistake in this
  repository's own code: that is the security review (GOTA-87).
- Dependabot needs "Dependabot security updates" and version updates switched on in the
  repository settings if they are not already; that is the owner's setting.
