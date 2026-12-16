# Runbook

Plain steps for the owner, for the day something has to be done and nobody remembers how. Each
procedure points at the page that explains it; this page is the order of things to do.

> **Status, said plainly (15 December 2026): none of these has been run on a real host.** Staging
> does not exist yet, the platform account is not made, and `deploy.mjs`, the off-site storage and
> the key rotation have only been run against stand-ins and invented data in tests. The rule of
> [staging.md](staging.md) is that a procedure is **rehearsed on staging before it is trusted**.
> The "Rehearsed on staging" column below is empty on purpose; fill in the date when it is true,
> and correct any step that turned out wrong. Until then read each procedure as a plan.

| Procedure | Rehearsed on staging |
| --- | --- |
| 1. First install | — |
| 2. Deploy | — |
| 3. Roll back | — |
| 4. Restore from a backup | — |
| 5. Rotate a key | — |
| 6. Add or remove a user | — |
| 7. The server does not answer | — |
| 8. The key is lost | — |

Where the commands run: **platform** means the hosting platform's shell or one-off job in the
server image (`node apps/server/bin/<name>.js`, because the container has no `.env` file and no
`npm`); **VPS** means the host, with `docker compose -f docker-compose.prod.yml --env-file prod.env run --rm server node apps/server/bin/<name>.js`.
On the owner's own computer the `npm run` forms in the linked pages work.

## 1. First install

Before starting, have ready: a password manager entry for each secret and a pen and paper.

1. Make the account on the chosen EU platform. Check three things in its own terms and write the
   answers in [hosting-plan.md](hosting-plan.md) and [privacy.md](privacy.md): the region is in
   the EU, a data processing agreement is offered, and where its staff can reach data from. If
   any fails, use an EU VPS instead ([deploy.md](deploy.md)).
2. Make **two** random keys, 32 bytes of hex each: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   twice. One is `GOTA_FILE_KEY`, the other `GOTA_BACKUP_KEY`. **Save both in the password manager
   and print the file key and keep the paper at home, before going on.** Losing it loses every PDF
   and medication record ([secrets.md](secrets.md)).
3. Set the secrets on the platform, never in git or the image: `DATABASE_URL`, `GOTA_FILE_KEY`,
   `GOTA_BACKUP_KEY`, `GOTA_ENVIRONMENT=production`, `GOTA_ALLOWED_HOSTS` (the public name),
   `GOTA_SECURE_COOKIES=1`, `GOTA_REQUIRE_TOTP=1`, `GOTA_TRUSTED_PROXIES` (the platform's proxy
   range, from its documentation), and the storage and mail settings of
   [backup.md](backup.md) and [alerts.md](alerts.md).
4. Set the health check to `/health` and the pre-deploy command to `node apps/server/bin/migrate.js`.
5. Deploy `main`. Open `https://<name>/health`: it must answer 200 with an empty body.
6. Make the first user: `node apps/server/bin/user.js add <name>` (platform shell), then
   `... totp <name>`. The two-factor secret and recovery codes are shown **once**: put the secret
   in an authenticator app and write the recovery codes on paper for that person.
7. Sign in, add a person, upload an invented report, open medication.
8. Set up the schedules (the platform's cron, [backup.md](backup.md) and [alerts.md](alerts.md)):
   `offsite.js send` daily, `offsite.js check` weekly, the alert mail daily. Run each once by hand
   and read the result. **Do not put real data in until `offsite.js check` has restored a backup
   successfully.**
9. Turn on the uptime workflow's variables ([monitoring.md](monitoring.md)) and set branch
   protection on `main` ([ci.md](ci.md)).

## 2. Deploy

1. On `develop`: CI green, and staging has deployed it ([staging.md](staging.md)): sign in, look at
   results, upload an invented report, read the deploy log.
2. `npm run release -- --dry-run`, read what it says, then `npm run release`. It moves `main` and
   tags `vX.Y.Z`. (Only the owner runs this; nothing else touches `main`.)
3. If the release adds a migration, make a backup first: `offsite.js send`
   (platform) or let `deploy.mjs` do it (VPS). A migration that removes something stops the deploy
   until it is allowed on purpose ([deploy.md](deploy.md)).
4. Wait for the deploy, then check `/health` and sign in.

## 3. Roll back

A rollback starts the **old code**; it does not undo a migration. Releases only add to the
database, so old code runs on it ([deploy.md](deploy.md)).

- **Platform:** redeploy the previous deployment from its history. Check `/health`.
- **VPS:** `node scripts/deploy.mjs --rollback`; `deploy.log` shows what is running.
- **If a migration was marked irreversible**, the rollback is a restore (procedure 4) from the backup
  made just before it, and anything entered since is lost. Say so to the household first.
- If the old version will not start either, go to procedure 7.

## 4. Restore from a backup

Use when the database is lost or damaged. A restore **never** merges and **never** overwrites: the
target database must be empty.

1. Stop the server so nothing writes while you work.
2. Find the newest good backup in the storage, or the `backups/` folder. Download it.
3. Check it first, touching nothing: `restore.js --verify <file>`. It must say every row count
   matches. If it fails with a key error, the wrong `GOTA_BACKUP_KEY` or `GOTA_FILE_KEY` is set.
4. Make an **empty** Postgres (a new database, or drop the damaged schema by hand after copying
   anything you can still read), point `DATABASE_URL` at it, and run `restore.js <file>`.
5. Start the server, run `rekey.js --check` (every sealed value must open), sign in, open a report
   and a medicine.
6. Everyone must sign in again: sessions are not in a backup.
7. **Delete again whoever deleted their account since that backup**; a restore brings them back
   ([storage-and-security.md](storage-and-security.md)).
8. Write down what was lost: everything saved after the backup. Work out whether it was a
   breach ([privacy.md](privacy.md), section 7).

## 5. Rotate a key

- **The file key**: follow [secrets.md](secrets.md) step by step (`rekey.js --check`, new key saved
  in both places first, stop the server, `rekey.js`, set the new key, start, `--check` again).
  Keep the old key while any older backup exists.
- **The backup key**: make a new one, save it in both places, set it, and make a backup. Backups
  made before it still need the old one; keep it until they are pruned (30 days by default).
- **A password:** `user.js password <name>` sets it and signs that user out everywhere. Do it for
  anyone whose password may be known.
- **The storage or mail key**: make a new one at the provider with the same limited rights, set it,
  run `offsite.js check`, then delete the old one at the provider.

## 6. Add or remove a user

- **Add:** `user.js add <name>` then `user.js totp <name>`; give the person the recovery codes on
  paper. Passwords are at least 14 characters. Only people of the household
  ([privacy.md](privacy.md)): for anyone else, stop and get advice.
- **Remove:** the person can do it themselves on the account page (it asks for the name and the
  password, and deletes every person, report, PDF and medicine). If they cannot, the owner runs
  `delete from app_user where username = '<name>'` in the database: everything cascades. Either
  way the data leaves the backups within `GOTA_BACKUP_KEEP_DAYS` days.
- **Lost phone, lost recovery codes:** `user.js totp <name>` again makes a new secret and new codes
  and signs the person out everywhere.
- **Someone is locked out:** the lock ends by itself after 15 minutes. To clear it now,
  `delete from login_failure where key = 'user:<name>'`.

## 7. The server does not answer

In this order, stopping at the first thing that explains it:

1. Is it the app or the host? Open `https://<name>/health`. Check the platform's status page.
2. 503 from `/health`: the database does not answer. Look at the database service on the platform
   (is it running, is the disk full?). The server needs no restart once it is back.
3. Nothing at all: read the server's log (one JSON line per request, errors have a code, never
   health data: [monitoring.md](monitoring.md)). Did a deploy just happen? Roll back (procedure 3).
4. Certificate expired (the uptime check warns 14 days before): fix the proxy or platform
   certificate; nothing in the app needs changing.
5. A wrong `Host` answers 421: check `GOTA_ALLOWED_HOSTS` matches the public name.
6. If the data may be damaged, **stop the server before trying anything**, then procedure 4.
7. Anything that looks like someone else got in: [privacy.md](privacy.md), section 7, and its 72
   hours start counting from the moment you become aware.

## 8. The key is lost

`GOTA_FILE_KEY` is held in two places (password manager, paper at home). Losing **both** cannot be
fixed: the PDFs, medication records, health service numbers and second-factor secrets are sealed
under it and unreadable without it.

1. First look again: the password manager's history, the platform's variables (it may still hold
   it), an old `.env` or `prod.env`, a backup of the computer that ran `npm run setup`.
2. If the **server still runs** with the key, copy it out of the platform now and save it in both
   places again.
3. If the key is truly gone: what is still readable is the plain columns (results, report dates,
   reference ranges). The people's names, birth dates and beneficiary numbers, the PDFs, medicines, prescriptions, visits, health service numbers and two-factor secrets are not.
   The people have to be made again by hand, and the results re-attached by re-adding the reports.
   Re-add the PDFs from the originals if the household has them, make a new key, and make a new
   user with `user.js add` and `totp`. Tell the household what was lost.
4. The cause of a loss is a process failure: after it, do procedure 5 on rehearsal, and check
   `rekey.js --check` monthly so a bad copy is found while the good one still exists.
