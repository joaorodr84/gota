# Backup and restore

`npm run backup` writes the whole database to one encrypted file. `npm run restore` brings it back.
Both need the server's `.env` (or the host's variables) and nothing else installed: no `pg_dump`.

## Two keys, kept apart

| Key | Opens |
| --- | --- |
| `GOTA_BACKUP_KEY` | The backup file itself (AES-256-GCM, 64 hex characters, never the same as the file key) |
| `GOTA_FILE_KEY` | The sealed values inside it: PDFs, medication, health service numbers, second-factor secrets |

A stolen file is useless without the backup key, and with only the backup key the most it shows is
what the database shows with no file key: names, dates and results, but no PDFs or medication. Keep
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

## What the file is

Gzip, then AES-256-GCM in 1 MiB frames whose authenticated data names their position and whether
they are the last, so a dropped, swapped, repeated or cut-off frame fails. The content is lines of
JSON, one batch of rows each, every value as text (bytea as base64) so nothing is rounded. It holds
data and not the schema: the schema is the migrations, which a restore applies first; the file
lists those it was made under and a restore refuses a file from a newer Gota.
The tables are read from the database catalog, so one added later is included without a change
here. Code: [apps/server/src/backup/](../apps/server/src/backup/).

Not yet here: sending the file off the host, keeping it a set number of days, and the monthly
restore check (GOTA-76).
