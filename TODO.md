# Gota TODO

The active backlog. Every item carries a `GOTA-<n>` ID registered in [TASKS.md](TASKS.md). An item
leaves this file in the commit that closes it.

## Priorities

Every item has a `[P1]`–`[P4]` tag, assigned when it is added. **P1** do next · **P2** queued ·
**P3** wanted, not urgent · **P4** parked.

## Backlog

- **GOTA-47 · [P4]** Fill in a medicine from Infarmed's database instead of typing it. Parked until its price and terms of use are confirmed in writing with Infarmed; a draft request is in [docs/infarmed-request.md](docs/infarmed-request.md), for the owner to send.
- **GOTA-56 · [P3]** Installable web app over HTTPS. Needs GOTA-55 and the hosting tasks, starting with GOTA-68 and GOTA-72. See [docs/mobile.md](docs/mobile.md).
- **GOTA-57 · [P4]** Parked until the installable web app (GOTA-56) proves not enough. See [docs/mobile.md](docs/mobile.md).
- **GOTA-58 · [P2]** In the workbook import preview, ask how often each medicine with no time of day is taken. Today they all come in as S.O.S., which is wrong for a weekly one and leaves it out of the forecast.
- **GOTA-59 · [P2]** `npm run backup` and `npm run restore`: the database in one encrypted file, with a restore that is tested. Today it takes three Docker commands, and the data now includes medication.
- **GOTA-60 · [P2]** One To do page across all people, so nobody has to switch person to find that something is due.
- **GOTA-61 · [P3]** One PDF with the medication table, the latest out-of-range results with their trend, and the prescriptions about to end.
- **GOTA-62 · [P3]** Store the scan, encrypted like other reports, so a value can be checked again later.
- **GOTA-63 · [P3]** Straighten and clean the image before OCR, read the reference column a second time, and put a mark on the page where each value was read.
- **GOTA-64 · [P3]** On adding a guide, list medicines that are new, missing, or have a different strength or name from the saved list. It lists differences only and judges none.

## Hosting

Gota will be hosted. Order, risks and open questions: [docs/hosting-plan.md](docs/hosting-plan.md). Nothing is deployed until the P1 items are done and GOTA-87 has passed.

- **GOTA-68 · [P1]** Owner decision, written in [docs/hosting-plan.md](docs/hosting-plan.md): which host and country (health data: stay in the EU), who may have an account (only people the owner knows, or anyone), and the legal basis. Blocks everything below.
- **GOTA-69 · [P1]** `Dockerfile` and `.dockerignore`: Node 22 slim, production dependencies only, runs as a non-root user, no `.env`, `data/` or `user-data/` in the image. The container's health check uses GOTA-70.
- **GOTA-70 · [P1]** `GET /health`: answers 200 only when the database answers, returns no data and no version detail. Used by Docker and the uptime check.
- **GOTA-71 · [P1]** `docker-compose.prod.yml`: database (not published on any port), server (`HOST=0.0.0.0` inside the container network only) and proxy; `restart: unless-stopped`, health checks, log rotation, volumes for the database and the proxy's certificates. `GOTA_FILE_KEY` comes from the host, never from the image.
- **GOTA-72 · [P1]** Caddy in front: automatic HTTPS, redirect from HTTP, HSTS, `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`. Set `GOTA_SECURE_COOKIES=1` and `GOTA_ALLOWED_HOSTS`, and trust `X-Forwarded-Proto` only from the proxy. Test: the cookie is `Secure`, and a wrong `Host` is refused.
- **GOTA-73 · [P1]** The login lock is in memory and resets on restart ([docs/storage-and-security.md](docs/storage-and-security.md)): move it to Postgres, and also limit by client address, read from the proxy's header only when the request comes from the proxy.
- **GOTA-74 · [P1]** Today `npm run user -- add` is the only way in; keep it that way (no public sign-up) and say so in a test. Add two-factor sign-in (TOTP) with recovery codes, required for every account once hosted. Longer minimum password.
- **GOTA-75 · [P1]** Where `GOTA_FILE_KEY`, the database password and the mail password live on the host (not in git, not in the image, file permissions `600`), who holds a copy, and `npm run rekey`: re-seal every PDF and every medication record under a new key, tested on invented data. Losing the key loses the data.
- **GOTA-76 · [P1]** Extends GOTA-59: a scheduled encrypted dump sent off the host (a second provider, in the EU), kept for a set number of days, with a monthly restore into a scratch database that checks row counts. The file key is backed up separately from the dump. A failed backup raises an alert (GOTA-81).
- **GOTA-77 · [P2]** Cap the size of an upload (PDF, scan, workbook), of a request body and of the time the parsers and OCR may take, and the number of parses at once, so one large file cannot stop the server. Each limit has a test and a stated number.
- **GOTA-78 · [P2]** CI on every push: `npm test`, and a build of the image from GOTA-69. A failing check blocks the merge to `main`. Fixtures stay invented; nothing real is ever uploaded to CI.
- **GOTA-79 · [P2]** A push to `main` builds the image, runs the migrations, starts the new version and checks `/health`; if it fails, the old image stays. `npm run release` and the `VERSION` file name the tag that was deployed. Migrations that cannot be undone are called out in the commit body.
- **GOTA-80 · [P2]** A second, separate deployment with its own database and its own key, with invented people and reports only, used to try each release before `main`. Never restore a production backup into it.
- **GOTA-81 · [P2]** Server logs with a request id, status and timing and no names, results, medicine names or file names. An uptime check on `/health` and an alert to the owner by email or phone, and one for a failed backup. Decide first whether any third-party error tracker may be used: it would receive data from a health app, so the default is no.
- **GOTA-82 · [P2]** `npm run alerts` needs a schedule on the host (a timer or a small container) and mail settings. Say which, make a missed run visible, and keep alert content within what [docs/alerts.md](docs/alerts.md) already allows.
- **GOTA-83 · [P2]** A user can download everything they own in one file, and delete their account with every person, report, PDF, medicine and prescription under it, after confirming. Deleted data leaves the next backup within a stated number of days. Tests prove nothing is left, and that no other user's data is touched.
- **GOTA-84 · [P2]** `docs/privacy.md`: what is kept, why, for how long, who can see it and where it is stored, in Portuguese and English; a data protection impact assessment (health data is special category, GDPR article 9); what to do within 72 hours of a breach. Needs GOTA-68. Get advice before anyone outside the household is served.
- **GOTA-85 · [P2]** `docs/runbook.md` in plain steps: first install, deploy, roll back, restore from backup, rotate a key, add or remove a user, the server does not answer, the key is lost. Each procedure has been run once, on staging (GOTA-80), before it is written down as working.
- **GOTA-86 · [P3]** A weekly `npm audit` and image scan, and a rule for how fast a serious finding is fixed. Pin the base image by version, and say how it is updated.
- **GOTA-87 · [P3]** Run `/security-review` and a manual pass over sign-in, sessions, uploads, the Host and cookie checks and the headers from GOTA-72, with the server on the internet but on staging. Fix what it finds before the first outside user. Update [docs/storage-and-security.md](docs/storage-and-security.md) at the same time.
