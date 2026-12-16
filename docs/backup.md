# Backup and restore

`npm run backup` writes the whole database to one encrypted file. `npm run restore` brings it back.
Both need the server's `.env` (or the host's variables) and nothing else installed: no `pg_dump`.

## Two keys, kept apart

| Key | Opens |
| --- | --- |
| `GOTA_BACKUP_KEY` | The backup file itself (AES-256-GCM, 64 hex characters, never the same as the file key) |
| `GOTA_FILE_KEY` | The sealed values inside it: PDFs, medication, health service numbers, second-factor secrets |

A stolen file is useless without the backup key, and with only the backup key the most it shows is
what the database shows with no file key: results and their dates, but no names, birth dates, PDFs or medication. Keep
both keys in the password manager and on paper, as [secrets.md](secrets.md) says, and never next
to a backup. `npm run setup` writes both into a new `.env`; for an older `.env`, add
`GOTA_BACKUP_KEY=` with the output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## Commands

```sh
npm run backup                          # backups/gota-<date>-<time>.gotabk (the folder is ignored by git)
npm run backup -- some/where/file.gotabk
npm run restore -- --verify <file>      # loads it into a scratch schema, checks it, drops it
npm run restore -- <file>               # loads it into the EMPTY database in DATABASE_URL
```

- **Verify first, and often.** `--verify` loads the file into a scratch schema of the same
  database, checks every table's row count against the file's own, opens every sealed value with
  the file key, and drops the scratch schema. It touches no real data. A backup that has not been
  verified is a hope, not a backup.
- **A restore never merges and never overwrites.** A database with rows is refused. To restore over
  a broken one, start from an empty database (a new Postgres, or a dropped schema), by hand.
- It is **all or nothing**: one transaction, and a count that does not match rolls it back.
- Sessions and sign-in locks are not in a backup. After a restore everyone signs in again, and
  nobody can be signed in by a stolen file.

## Tried on real data

On 16 December 2026 the first backup of the developer's own database was made and verified with
`restore --verify`: every table's row count matched and every sealed value (report files, medicine
and prescription records) opened with the file key, and `rekey --check` agreed. It was on the same
computer as the database, so it is a rehearsal and not yet a backup: a copy has to leave the
computer (an external drive, or the off-site storage below) before it protects against losing it.
The restore into an empty database, not only the verify, has still never been done on real data.

## What the file is

Gzip, then AES-256-GCM in 1 MiB frames whose authenticated data names their position and whether
they are the last, so a dropped, swapped, repeated or cut-off frame fails. The content is lines of
JSON, one batch of rows each, every value as text (bytea as base64) so nothing is rounded. It holds
data and not the schema: the schema is the migrations, which a restore applies first; the file
lists those it was made under and a restore refuses a file from a newer Gota.
The tables are read from the database catalog, so one added later is included without a change
here. Code: [apps/server/src/backup/](../apps/server/src/backup/).

## Off the host (GOTA-76)

A backup on the same machine as the database is lost with it. `npm run backup:send` makes one and
sends it to a **second provider, in the EU**, apart from the host:

```sh
GOTA_BACKUP_S3_ENDPOINT=https://s3.<region>.<provider>.example   # any S3-compatible storage
GOTA_BACKUP_S3_BUCKET=...  GOTA_BACKUP_S3_REGION=...
GOTA_BACKUP_S3_ACCESS_KEY=...  GOTA_BACKUP_S3_SECRET_KEY=...     # a key that may only write this bucket
GOTA_BACKUP_S3_PREFIX=gota                                      # optional
GOTA_BACKUP_KEEP_DAYS=30                                        # default 30
GOTA_BACKUP_DIR=/mnt/backups                                    # instead of S3: a folder
```

| Command | What it does | Run it |
| --- | --- | --- |
| `npm run backup:send` | Makes a backup, uploads it, checks the storage lists it at the same size, then deletes the ones older than `GOTA_BACKUP_KEEP_DAYS` | every day |
| `npm run backup:check` | Fetches the newest backup and restores it into a scratch schema: every row count must match and every sealed value must open with `GOTA_FILE_KEY` | once a month |
| `npm run backup:status` | Fails when there is no backup or the newest is older than 36 hours (`GOTA_BACKUP_MAX_AGE_HOURS`) | every hour, from the uptime check |

- **Nothing older is deleted until the new one is confirmed**, and the newest three are never
  deleted whatever their age, so a long outage cannot empty the storage.
- Every command exits 1 on any failure and prints the reason (never a value, never what the storage
  sent back). A scheduler that mails or messages on a non-zero exit is the failure alert (the uptime
  workflow does it, GOTA-81), and `backup:status` is what catches a schedule that silently stopped.
- **The schedule** is the platform's own cron (a job that runs `node apps/server/bin/offsite.js send` in the server
  image; the npm scripts read a `.env` file that the container does not have) or, on a VPS, the host's: `0 3 * * * docker compose -f docker-compose.prod.yml --env-file prod.env run --rm server node apps/server/bin/offsite.js send`.
  The job needs the same variables as the server plus the storage's. Which of the two applies is
  settled when the host is (GOTA-68); nothing here depends on it.
- **Give the storage key the least it needs**: write and list and delete in one bucket, nothing
  else, and no other use. The files are encrypted before they leave, so the storage never holds
  anything readable, but a leaked key could still delete them. Turn on the provider's object
  versioning or retention lock if it has one: it covers a deleted backup.
- Deleted data leaves the backups when they age out: at most `GOTA_BACKUP_KEEP_DAYS` days (GOTA-83).
- The signing for S3 is written here, not taken from an SDK, and checked against Amazon's published
  test vector and a stand-in server. It has **not yet been run against a real provider**: do the
  first `backup:send` and `backup:check` by hand and read the result before relying on it.
