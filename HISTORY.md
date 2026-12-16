# Building Gota

The engineering narrative, told by era: why things were built the way they were. What the app does
is in [CHANGELOG.md](CHANGELOG.md).

## Era 1 — Setting the rules (14 December 2026)

The repository started empty, with its working rules taken from DigiSpin: task IDs, a branch per
task, Conventional Commits, and `develop` ahead of a release-only `main`. Two things were added
because Gota handles health data in a public repository: real reports are ignored by git, and test
fixtures must be invented (GOTA-1).

## Era 2 — Reading the first reports (14 December 2026)

Parsers came first, as `apps/parsers`, so the future web app can import them. One engine does the
reading and each lab is a short settings file, chosen over three separate programs so that a layout
change is an edit to a list or a number. Every unread line in the result column raises a warning
(GOTA-4).

LABETO prints SI units on a second line, per-age limits for one enzyme and two counts for urine sediment. (GOTA-2)

TEST IT prints one limit in a note under the result and words the atherogenic index as the risk side, which a plain range reading gets backwards. (GOTA-3)

Affidea repeats earlier results in a last column, which is not read, and prints remarks in the result column, which are kept as notes. (GOTA-9)

The guide was written with the parsers, while the reasons were fresh, so a layout change can be handled without AI (GOTA-8).

For storage, a local encrypted database is proposed over a hosted one, pending a decision (GOTA-10).

## Era 3 — The web app (14 December 2026)

Postgres was chosen by the owner over the local SQLite proposed in Era 2. Lab limits got their own table, so they outlive the reports they came from (GOTA-5).

There is no sign-up page: users are created from the command line by whoever runs the server, which removes a whole class of attack from a health database. Passwords use scrypt from Node itself, not an added Argon2 dependency (GOTA-11).

The PDF files live in the database, encrypted with a key kept outside it, so a stolen dump does not give them away. The results themselves stay in plain columns so they can be queried. The server parses every upload again instead of trusting values sent by the browser (GOTA-12).

The front end is plain JavaScript modules with no framework and no build step, so a parser and a screen can be changed with a text editor. Elements are built node by node, so nothing read from a PDF can become markup, and the content security policy allows no inline code (GOTA-13).

The results page draws each value between the two posts of its reference range. Charts give every date its own limits instead of one band, because labs differ. The chart is hand-written SVG: a charting library would have been the largest thing in the app (GOTA-6, GOTA-7).

Setup writes the secrets once and never rewrites them, because a new file key would orphan every stored PDF. The Compose file could be checked for syntax but not started while being written, for lack of access to the image registry (GOTA-16).

## Era 4 — A second set of reports (15 December 2026)

Eight more reports showed that one lab changes its layout over the years: a history column appeared, headings changed case, names were shortened and, in some files, the power in "x10^12/L" is missing from the text although it is printed. Each of these was reported as a warning rather than read wrongly, which is what the warnings are for (GOTA-22).

## Era 5 — Looking at one report (15 December 2026)

The results page only showed the latest value of each test. It can now show one report, picked on the page or from the report list, listing only that report's tests while the trend and history still cover them all. The choice is kept in the address by replacing it, so open rows stay open (GOTA-27). Two reports can also be put side by side, the older on the left, each value shown with the limits it was judged against and only the out-of-range side coloured (GOTA-28).

## Era 6 — Choosing how it looks (15 December 2026)

A Settings page now holds the theme and the language, which moved off the Account page. The default
theme, Gota, still follows the device, while Dark and Light override it, and the choice is saved in
the account. Their page and text colours were copied from the owner's themes repository rather than
taken as a dependency, because that package is private and this repository is public (GOTA-29).

## Era 7 — Reports no parser can read (15 December 2026)

Scanned reports have no text to parse, and the per-person JSON format already documented had nothing
reading it. The Add page now takes such a file, and saves only after the user says the values were
checked against the original. The server checks the file itself, on preview and again on save: a
file off the format is refused whole, while a value that contradicts its printed text or its flag is
a warning. A schema validator was rejected as a new dependency (GOTA-31).

## Era 8 — What changed between two reports (15 December 2026)

Back to the comparison from Era 5, which put two reports side by side but left the reader to work
out what had changed. A change column now gives the difference and says when a limit was crossed,
and tests found in only one report are folded away. Only crossings are coloured, because up is not
good or bad in itself, as HDL and LDL show. A two-dot gauge and comparing three or more reports
were rejected for now: the first is confusing when limits differ and tight on a phone, and the
per-test chart already shows the trend. The column is still cramped on a phone, left to GOTA-32 (GOTA-30).

## Era 9 — The old values too (15 December 2026)

The import first left out `earlierResults`, the history columns a later report prints, because they
name no lab and carry no range. Leaving them out lost years of history that no other file holds.
They are now saved under the lab of the earliest report that printed them and marked as such; a
full report of the same date replaces them test by test (GOTA-33).

## Era 10 — Medication (15 December 2026)

Gota grew a second area. Guides are read by position, like lab reports; everything about medication
is encrypted in the database, unlike results, because a medicine list says more about a person than
a column of numbers, and nothing needs to query it (GOTA-39, GOTA-41). The forecast errs early on
purpose: packages that would expire before they are needed are not counted as stock, which the
spreadsheet it replaces did (GOTA-44). The workbook importer reads the file's own XML, with no
spreadsheet library, and previews everything before saving (GOTA-53). The medication table is drawn
as a PDF in the browser, so it never leaves the machine (GOTA-52).

## Era 11 — Scans and alerts (15 December 2026)

OCR was measured before it was designed around: on two real scans, checked privately, it found only
part of the values and misread some limits. So it fills a form that a person confirms row by row
beside the page, instead of saving anything. It runs locally, through pipes (GOTA-24). Alert emails
carry counts and dates and no names (GOTA-49).

## Era 12 — Hosting (15 December 2026)

Gota is to leave the owner's computer, so the first step was a decision, not code. It is for the
household only, on an EU platform such as Railway in an EU region, with an EU VPS as the fallback if
the region, data processing agreement or support access checks fail before the first deploy. The
provider is not meant to see the data, but the limit of sealed columns is accepted. The second copy
of `GOTA_FILE_KEY` is held offline by the owner. The legal basis is the GDPR household exemption
(article 2(2)(c)), recorded as the owner's reasoning and not as legal advice; it ends if anyone
outside the household gets an account (GOTA-68).

The first piece of code for it is a `/health` endpoint that answers only 200 or 503 with an empty
body and is handled before the Host check, so the platform can probe by container address without
widening the allow-list (GOTA-70).

The server also has a container image recipe, a `Dockerfile` and `.dockerignore` that run it as a
non-root user with production dependencies only and keep every secret and all personal data out of
the image. It has not been built yet, because Docker is not installed on the development machine
(GOTA-69).

The production compose file (`docker-compose.prod.yml`) ties the pieces together as a database, the server and a Caddy proxy, with only the proxy reachable from outside. Like the image, it has not been run yet (GOTA-71).

The proxy's Caddyfile gets the certificate automatically, redirects HTTP to HTTPS, adds Strict-Transport-Security (one year, without `includeSubDomains` or `preload`) and removes the `Server` header. It does not repeat the three policy headers the Node server already sends. Caddy has not been run yet, so the file is only checked as text (GOTA-72).

The sign-in lock moved from memory to a Postgres table, so a restart no longer clears it, and a second counter now locks one client address after 20 failures whatever names it tries. The address is the connection's own unless the connection comes from a proxy listed in `GOTA_TRUSTED_PROXIES`, in which case the last `X-Forwarded-For` entry is used. The new database tests ran against a local Postgres in their own schema; the older `server.test.js` was not run (GOTA-73).

Sign-in can now ask for a second factor: a six-digit TOTP code (RFC 6238, written without a library and checked against the RFC test vectors) or one of 10 one-time recovery codes typed in the same field. It is set up from the command line only, because setup in the web app would let a stolen session add a second factor of the thief's choosing. `GOTA_REQUIRE_TOTP=1`, set in the production compose file, stops a user without one from signing in. The minimum for new passwords went from 10 to 14 characters. The new database tests ran against a local Postgres in their own schema; the older `server.test.js` was not run (GOTA-74).

Secrets now have a written home and the file key can be changed. `docs/secrets.md` says where each secret lives (platform variables, `prod.env` with mode 600 on a VPS, `.env`), who holds copies (the owner: a password manager and a printed copy at home, per GOTA-68), that the database dump never holds the key, and how to rotate it while keeping the old key as long as older backups exist. `npm run rekey` re-seals every sealed value under a new key in one transaction, under a share-row-exclusive lock so writers wait, and reads everything back under the new key before committing; a value that does not open stops the run with nothing changed. `--check` opens every value with the current key and counts them per kind, and is also the check to run after restoring a backup (GOTA-76). The new key comes from `GOTA_NEW_FILE_KEY` or a hidden prompt, never an argument, and the tool does not rewrite `.env` itself, because a failure between the two steps would lose the data. A test lists every `bytea` column, so a new sealed column missing from `rekey.js` fails. The 4 new tests ran against a local Postgres in their own schema with invented data; it has not been run on a database with real data (GOTA-75).

The database can now be backed up and restored with one command each (GOTA-59). `npm run backup` writes everything to one encrypted file, and `npm run restore -- <file>` loads it into an empty database. `npm run restore -- --verify <file>` loads it into a scratch schema of the same database, checks each table's row count against the file's own, opens every sealed value with `GOTA_FILE_KEY` (reusing `verifyAll` from GOTA-75) and drops the scratch schema. It is written in Node against the Postgres catalog and not with `pg_dump`, which is not in the image or on every host, needs the same major version as the server, and may not be allowed on a managed platform; a table added by a later migration is included without anyone remembering. The read is one repeatable-read read-only transaction, so the copy is one moment, and every value travels as text (bytea as base64) so nothing is rounded. The schema is not in the file: a restore applies the migrations first and refuses a file made under migrations it does not have. Sessions and sign-in locks are left out on purpose, so a stolen backup cannot sign anyone in. The file is gzip then AES-256-GCM in 1 MiB frames whose authenticated data names the frame's position and whether it is the last, so a dropped, swapped, repeated, cut-off or extended file fails. It uses a new key, `GOTA_BACKUP_KEY`, which must differ from `GOTA_FILE_KEY`. A restore never merges or overwrites: a database with rows is refused, and the load is all or nothing in one transaction with row counts checked before commit. The 10 new tests ran against a local Postgres in their own schemas (7) or without a database (3); the commands were smoke-tested on an empty scratch schema only and have not been run on a database with real data. Sending the file off the host, retention, scheduling and the monthly check are left to GOTA-76.

The backup can now leave the host, and a restore of it can be checked (GOTA-76). `npm run backup:send` makes a backup, sends it to a second provider, checks that the storage lists it at the same size, and only then deletes backups older than `GOTA_BACKUP_KEEP_DAYS` (default 30), never going below the newest 3 so a long outage cannot empty the storage; a failed or cut upload costs no older backup. `npm run backup:check` fetches the newest backup and restores it into a scratch schema, checking every row count and opening every sealed value with `GOTA_FILE_KEY` (the monthly drill); a wrong file key fails it. `npm run backup:status` fails when there is no backup or the newest is older than 36 hours (`GOTA_BACKUP_MAX_AGE_HOURS`), for the alert in GOTA-81 to call. Every command exits 1 on failure with a reason that holds no value and nothing the storage sent back. The destination is any S3-compatible storage or a folder. The S3 signing (AWS Signature V4) is written in one file instead of pulling in an SDK of many megabytes that would hold the storage password; uploads use `UNSIGNED-PAYLOAD` so the file is not read twice, acceptable because the file is encrypted and authenticated by its own frames. A third-party ping service for the alert was rejected, because GOTA-81 says the default is no third party. The schedule is the platform's cron or the host's, documented in `docs/backup.md`. The 8 new tests ran against a local Postgres in their own schemas; the signature equals Amazon's published `get-vanilla` test vector. The S3 code has not been run against a real provider (only that vector and a stand-in server), the restore drill has not been run on real data, and no scheduler is configured yet because the host is not chosen.

Uploads, requests and parsing now have limits, each with its number and reason in one table, `apps/server/src/limits.js` (GOTA-77). JSON is capped at 100 KB, a PDF, scan or workbook at 10 MB, headers at 16 KB; a workbook may unpack to 40 MB in total, because the old per-part cap of 20 MB x 500 parts allowed 10 GB from a small zip; a PDF may have 40 pages. Time is bounded too: 15 s for headers, 120 s for a request, 20 s to read a PDF, 150 s of OCR per scan (it had been unbounded, up to 36 minutes of two programs flat out). At most 2 PDFs or workbooks and 1 scan are read at once; extras get 503 busy with Retry-After: 10, because a queue was rejected as holding connections and memory for the very requests to shed. The 20 s parse timeout stops waiting and frees the place but cannot interrupt a synchronous loop inside PDF.js; the page cap bounds that work, and a killable worker thread was rejected as too large a change for a household app. The older database suite `server.test.js` was run for the first time since the hosting work began, as a temporary copy in its own scratch schema: all 23 tests pass with every hosting change in place.

A GitHub Actions workflow now runs on every push and pull request (GOTA-78), with a read-only token and no secrets. It checks that git tracks no real data, runs `npm test` against a Postgres 17 service container and fails if any test was skipped (a skipped database test looks like a pass), and builds the image, checks it and starts it to answer `/health`. This is the first time the Dockerfile and compose file from GOTA-69 and GOTA-71 are built or validated, and the workflow has never been run: no Docker or Actions on the development machine, so the first run on GitHub is the real test. Making the checks block a merge to `main` is a repository setting, described in `docs/ci.md` and not changed by this commit. Deploying or publishing the image was rejected here and is left to GOTA-79.

The CI workflow from GOTA-78 has now run on GitHub, for the push of `develop`, and all three jobs passed on the first run: no real data tracked, `npm test` against Postgres with zero tests skipped, and the image built, ran as non-root, held no secrets, had Poppler and tesseract with Portuguese, started against Postgres and answered 200 on `/health` and 421 for a wrong Host. So the Dockerfile and compose file are now confirmed by a real build.

Deploying is now scripted, with a rollback (GOTA-79). `npm run release` (`scripts/release.mjs`) automates the Releases section of `CLAUDE.md`: only from `develop`, with a clean tree, `develop` pushed, `VERSION` as X.Y.Z, the tag absent locally and on origin and `main` an ancestor of `develop`; then `main` fast-forwards, the tag `vX.Y.Z` is made, both are pushed and it returns to `develop`. `--dry-run` changes nothing, it never merges or forces, and it stops when `main` has a commit `develop` lacks. It was not run on this repository, because a release is the owner's deliberate action; 5 tests run it against real throwaway git repositories (a bare origin and clones). `apps/server/bin/migrate.js` applies the migrations and exits, so it can be a platform's pre-deploy command. `scripts/deploy.mjs`, the VPS fallback, builds `gota:vX.Y.Z-<commit>`, takes a backup first when there are new migrations (a failed backup aborts; `--skip-backup` is a knowing override), runs `migrate.js` with the new image before the new server starts so a failing migration stops the deploy while the old version still serves, replaces the server with `compose up --wait` on the image's `/health` check, and starts the previous image again if the new one is not healthy. `deploy.log` (ignored by git) records tag, commit, time and result, and `--rollback` starts the successful deploy before the current one. Rolling back restarts old code and does not undo migrations, so a release's migrations must only add: the deploy refuses a new migration containing drop, rename, a column type change, set not null, truncate or delete from unless run with `--allow-irreversible`, and a commit with such a migration says `Irreversible migration: <file>, <what it removes>, <how the data is kept>` in its body (none exists yet). `.github/workflows/deploy.yml` runs on a successful CI of `main`, deploys exactly the commit CI passed over SSH with a pinned host key (never `ssh-keyscan`), never runs two deploys at once, and does nothing until the repository variable `GOTA_DEPLOY_HOST` is set. `docs/deploy.md` covers the order, the platform path and the VPS path. Writing config for a specific platform (Railway) was rejected, because there is no account to check it against. The 17 new tests pass, but `deploy.mjs` and `deploy.yml` have only run against a pretend docker and git and in text tests; their first real run on a host is the real test, on staging (GOTA-80) first.

Staging now exists as code, a second deployment with its own host, database and keys that holds invented data only, so `develop` is tried there before `main` (GOTA-80). Real data is kept out by five locks. `GOTA_ENVIRONMENT` is development, staging or production (unset means production, a typo is an error), and a new `instance` table, written by code and not by a migration, is claimed by the first server to start on a database, so a server of another environment refuses to start on it (checked in `main.js`, `migrate.js` and restore); the table is left out of backups, so a restore cannot carry the marker. Backup headers name their environment and a restore refuses a file from another one, with no override flag; old backups without the field count as production. `npm run seed:staging` refuses outside staging, on a database not marked staging and on one that already has users, then creates `staging-ana` and `staging-rui`, enrols two-factor and prints each secret and the recovery codes once, and fills one person with three invented Affidea reports a half year apart, a medicine, a prescription and a second person by calling the app's own HTTP routes in-process, so staging holds data that went through the code about to be released. Seeding by inserting rows directly was rejected because it would skip the routes being tried, and a flag to force a restore across environments was rejected too. The invented PDF builders moved from `test/make-pdf.js` to `src/invented.js` because the image has no test folder. `/api/me` returns the environment and the web app shows a red banner on every screen in staging. `deploy.yml` gets a second job that deploys `develop` to staging after CI, with its own host variables, its own secret `GOTA_STAGING_KEY` (never the production key) and `--skip-backup`, and the production job is limited to `main`; both do nothing until their host variable is set. The 6 new tests ran against a local Postgres in their own schemas, and with `TEST_DATABASE_URL` set every database test file passes (68 pass, 0 skipped), including the older `server.test.js` as a temporary copy in a scratch schema. No staging environment exists yet: nothing was deployed, the staging deploy job and the seed have only run in tests, and creating the environment is the owner's step once a host is chosen.

The server now writes one JSON line per request to stdout and records, in `docs/monitoring.md`, that no third-party error tracker is used (GOTA-81). A line holds the time, a random request id (also returned as `x-request-id`; a client-sent id is ignored), the method, the route pattern with `:id` in it and never the path, the status, the milliseconds, the error code when there is one, and `aborted` when the client left first. No user or person name, result, medicine name, file name, path number, query, header, cookie, body or client address is ever logged, an unexpected error logs its code and not its message, and `/health` is not logged. A test sends invented canary strings in the path, query, headers, JSON body, file name and cookie and fails if any reaches an access or error log. An error tracker (Sentry and the like) was rejected because its reports carry request details and variable values, which for a health app is data sent to a third party; if the log is ever not enough, fields are added one at a time. Alerts come from `.github/workflows/uptime.yml`, which runs every 10 minutes from outside the host: `/health` must answer 200 within 20 s (retried twice after 15 s pauses), the TLS certificate must have more than 14 days left, and, when `GOTA_BACKUP_CHECK=1`, the newest backup must be under 36 hours old. A failed run is the alert, through the emails and mobile pushes GitHub already sends; run logs are public, so the address and storage names are masked first. GitHub schedules can run late and are switched off after 60 days without a push, and the check cannot see inside the app. The 7 new tests pass without a database. The uptime workflow has not run on GitHub yet and the email and phone notices have not been tried: step 4 in `docs/monitoring.md`, a run with a wrong `GOTA_URL`, is the test.

The alert mail now has a schedule and a missed run is visible (GOTA-82). The schedule is the platform's cron job or the VPS's cron, not a container that loops and sleeps, which was rejected because it is a program whose only job is to be quietly dead one day, with nothing to say so; a cron job starts fresh and has a log and a failure notice. `npm run alerts -- --all` mails every address in `GOTA_ALERT_TO` (`user=address,user=address`, parsed strictly, a malformed value is an error), so addresses live in a secret and not on a command line that would show in a log; a failure for one address does not stop the others, output is counts only, and the exit code is 1 when any failed. The mail's content is unchanged, and a test sends invented canary names and checks none appears in what is mailed. Migration 008 adds `job_run`, which records the last success or the error code of each real run (a dry run records nothing, and no address or name is stored); the server arms the job at start when `GOTA_ALERT_TO` is set, so a schedule that never runs also shows. After 36 hours without a success `/api/me` says `alertsLate` and everyone signing in sees a red banner in Portuguese and English; `npm run alerts -- --status` exits 1 when late, for a host monitor. The 7 new tests ran against a local Postgres in their own schemas, and with `TEST_DATABASE_URL` set every database test file passes (75 pass, 0 skipped), including the older `server.test.js` as a temporary copy in a scratch schema. No mail has been sent through a real mail server (only a pretend one and a refused connection), and no schedule is configured because the host is not chosen.

A user can now take everything out and delete the account (GOTA-83). `GET /api/me/export` returns one JSON file with the account settings, each person's history, the original report PDFs as base64 and the medication; `DELETE /api/me` needs the typed user name and the password again and runs one `delete from app_user` that cascades to every table. The export leaves out prescription access and option codes, the guide PDFs that print them, and the password, TOTP secret and recovery codes, and its `notes` field says so. Asking for the second factor again on delete was rejected because it would lock out someone who lost the device; deleting without the password was rejected because an open session on a shared computer could erase a household's records. `docs/storage-and-security.md` now says deleted data leaves backups within `GOTA_BACKUP_KEEP_DAYS` (default 30), that a bucket retention lock or a hand-kept copy can make it longer, and that restoring an old backup brings a deleted account back. The 6 new tests cover the export content, no other user's data in it, unsigned requests refused, wrong password or name deleting nothing, every table cascading from `app_user` (a catalog check fails for a future table that does not), and a deletion removing exactly the user's rows. With `TEST_DATABASE_URL` set, 58 database tests pass and none are skipped, and `server.test.js` as a scratch-schema copy passes 23 of 23. The account page was not opened in a browser.

The privacy notice, impact assessment and breach procedure are now written down (GOTA-84), in `docs/privacy.md`, in English and Portuguese. It lists every kind of data kept (what it is, how it is protected at rest, how long it stays), why, who can see it (a user only their own; the owner; the hosting provider technically; the mail and backup providers), where it is stored, and the rights to export and delete from GOTA-83. A short GDPR article 35 impact assessment is a risk table that also says what is left uncovered: names, birth dates and results are plain columns. The breach procedure runs to 72 hours: stop it, understand it, notify the CNPD, tell people if the risk is high, record it. It is the owner's reasoning and not legal advice, written as if the GDPR applied in full, and it says to stop and get advice before anyone outside the household is served. Claims about the app (lock thresholds 5 and 20, 7-day sessions, 30-day backup keep, logs without health data, an alert mail naming no person or medicine) were taken from the code and docs of earlier tasks. A separate public notice page in the web app was rejected, because the household is the only user; it is for when someone outside it is served. The provider, region, agreement date, log retention and provider security contact are placeholders in square brackets, to be filled when the host is chosen, and no provider fact was invented. No lawyer has read it.

The runbook is now written (GOTA-85), in `docs/runbook.md`: eight procedures in plain numbered steps, for a first install, a deploy, a roll back, a restore from a backup, a key rotation, adding or removing a user, a server that does not answer, and a lost key. Each points to the page that explains it (deploy, backup, secrets, staging, monitoring, privacy). The commands were checked against the code (`bin/user.js add|password|totp`, `rekey.js --check`, `restore.js --verify`, `offsite.js send|check|status`, `migrate.js`), including that `user.js password` deletes the person's sessions and `user.js totp` signs them out. The page says plainly at the top that none of the procedures has been run on a real host, because staging does not exist yet, and its "Rehearsed on staging" column is empty on purpose, to be filled with dates as each becomes true, as `docs/staging.md` asks. Writing the steps as if they had been rehearsed was rejected. Nothing here was run.

The update routine is now written down and partly automated (GOTA-86). `.github/workflows/security.yml` runs every Monday and by hand: `npm audit --omit=dev --audit-level=high` (fails the run), a full audit that is only reported, and a Trivy scan of a freshly built image for high and critical findings with unfixed ones ignored (fails the run). `.github/dependabot.yml` opens weekly pull requests for npm (minor and patch grouped), Docker and GitHub Actions, and never merges. The Dockerfile base is pinned to `node:22.24.0-bookworm-slim` plus its sha256 digest, taken from Docker Hub's registry listing on 15 December 2026, and every `uses:` in the workflows is pinned to a full commit hash read through `gh api` from the real tags (checkout v4.4.0, setup-node v4.4.0, trivy-action v0.36.0), the same majors as before, so nothing behaves differently. `docs/updates.md` states the rule: critical or reachable-high within 2 days, other high within 7, medium within 30, low or unfixable looked at again weekly, a monthly rebuild to take Debian fixes, and a new Node major or Debian as its own task. A test in `ci.test.js` fails if an action is not pinned to a commit or the base image lacks a version and digest. `npm audit --omit=dev` reports 0 vulnerabilities locally and `npm test` passes, but Docker is not on this machine, so the new Dockerfile line, the security workflow and Dependabot have never run; the first Monday run or a manual run is the test, and Dependabot may need switching on in the repository settings.

The first security review is done and written down (GOTA-87), and it closes the hosting series except for the steps only the owner can take. It was a manual read of sign-in, sessions, two-factor, the Host and cookie checks, headers, every route that takes an id, uploads, SQL, static files, logs, export and delete, and the Docker and workflow files. Two things were fixed. Changing the password and deleting the account (GOTA-83) asked for the password with no failure counting, so a stolen session could guess it at hash speed; both now use the sign-in lock, moved out of `auth.js` into `src/login-lock.js` with the same thresholds (5 failures per name, 15 minutes, kept in Postgres). The headers gained `Cross-Origin-Opener-Policy: same-origin`. A new lock test in `account.test.js` and a header test in `health.test.js` cover both. What was accepted is written in `docs/storage-and-security.md`: person name, birth date and beneficiary number are plain columns (sealing them is cheap and left as the owner's decision, not put to them yet; sealing them now was rejected because it changes search and display), sessions last 7 days without renewal, `DATABASE_URL` needs `?sslmode=require` over the public internet, a botnet can still get past a per-name lock, and one key covers PDFs and TOTP secrets. With `TEST_DATABASE_URL` set, 59 database tests pass with 0 skipped and `server.test.js` passes 23 of 23 on a scratch schema; without a database the server suite is 94 passed and 64 skipped, parsers 26, web 45. It was not run against staging (none exists), it was reviewed only by the author of the code, and the `/security-review` command was not run, since its diff would be only these fixes.

The page showed the text "falsefalse" at the top-left of every screen (GOTA-88). `main.js` built the page with `root.replaceChildren(stagingBanner && h(...), alertsLate && h(...), ..., people.length > 0 && picker)`, and `replaceChildren` turns a skipped `condition && element` into the text "false"; the two banners came from GOTA-80 and GOTA-82, so with both off two falses were printed. The same pattern printed a stray "false" in `views/import.js` (an import already saved), `views/med/import.js` (workbook preview with no warnings) and `views/med/prescriptions.js` (guide preview with no warnings). `h` already dropped these values, which is why only `replaceChildren` calls were affected. `dom.js` gained `present` and `replaceWith(parent, ...children)`, which drop false, null and undefined, and the four call sites use it. Adding `.filter(Boolean)` at each site was rejected because it is easy to forget the next time, and changing `replaceChildren` globally is not ours to do. The new `apps/web/test/dom.test.js` has 3 tests, one of which fails if those four views stop using the helper; the web suite passes 48 of 48. It was missed because no test renders the page and nobody looked at it with the banners off. It was not verified in a browser.

## Era 13 — Bulk medication changes and a wider page (15 December 2026)

Three small tasks landed together, two about medication and one about the page, apart from the
hosting work of Era 12. Medication is sealed per person (see Era 10), so the usual fixes do not work:
a sealed value is bound to its person, so handing a row to another person cannot be a change of one
column.

A person's medication can be moved to another person (GOTA-66). Every medicine, prescription with
its guide PDF, and visit is opened as the old person's and sealed again as the new one's, in one
transaction with both people locked in id order. Rows keep their ids, so the links between them (an
item's medicine, a visit line's prescription) stay true without being rewritten. It is all or
nothing, and it is refused when the other person already has a prescription with the same number,
because the same prescription twice would count its packages twice. The panel is on the Import tab and
asks first, saying how many of each will move. Moving one item at a time was not built: the request
was for the whole import to go to the right person.

A person's medication can also be deleted in one step (GOTA-67), from the same tab, behind a
confirmation with the counts. Visits, prescriptions and medicines go in one transaction, and the
health service number stays, because it belongs to the person and not to the medication.

The page now uses a wider screen (GOTA-65): the page and header are capped at 96rem instead of 68rem,
with side padding growing from 1rem to at most 2rem. Paragraphs keep their own 70-character cap so
text stays readable, and removing the cap was rejected because rows and charts would stretch on a
very wide monitor. It was not looked at in a browser.

The server tests for the move and the deletion have never run: no Docker was available, and the only
reachable Postgres held real data, which those tests erase. The parser and web tests pass.

On 16 December 2026 the owner decided not to host Gota for now: only the development version has to be fully operational, and the repository stays prepared for hosting later (GOTA-90). A full audit found the code and tests fine but the words stale, so the docs now say plainly that hosting is prepared and parked, and docs/hosting-plan.md lists the six owner-only steps for when it is wanted. The hosting tasks and docs were kept, because they are the preparation.

The start-services agent was brought up to date with the hosting work (GOTA-91). Its start-up steps were unchanged, but its closing reminder was stale: it now says that passwords need at least 14 characters, that two-factor sign-in is off in development unless GOTA_REQUIRE_TOTP=1, that a new migration file needs a restart because the dev watcher does not see it, and that a .env without GOTA_BACKUP_KEY makes npm run backup refuse. The agent reports that last case in one line and never edits or prints .env. The agent was not re-run with the new text.

The first backup of the real development data was taken (GOTA-92). A new random GOTA_BACKUP_KEY was added to the developer's git-ignored .env with the owner's permission, because it was missing, and npm run backup wrote 1101 KB into the git-ignored backups/ folder. npm run restore -- --verify then reported every row count matching and every sealed value opening with GOTA_FILE_KEY (6 report files, 33 medicine records, 10 prescription records), and npm run rekey -- --check agreed. It is the first time backup, verify and rekey --check ran on real data; before, only invented data. Two limits stand, and docs/backup.md says them: the backup sits on the same computer as the database, so it is a rehearsal until a copy leaves the machine, and a restore into an empty database has still not been done on real data.

The development database was kept marked as production (GOTA-98). It is claimed as `production` because GOTA_ENVIRONMENT is unset in the developer's .env, and the owner, asked on 16 December 2026, chose to keep it. That database holds the owner's real data, which is what would one day move to a host. Its backups carry `production` in the header, so they restore into a hosted production database with no override and are refused by staging, which is the lock that keeps real data out of staging. Marking it `development` would need an override for that move and add nothing the staging lock does not already do. The cost is that there is no environment banner locally. If the choice is reversed, change .env and the one `instance` row after a backup, because changing only .env makes the server refuse to start (claimInstance). No code and no data changed; docs/staging.md records the decision.
