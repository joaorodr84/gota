# Gota

Blood-analysis PDFs in, a clear history of each person's results out, with no AI needed to run it.

A small web app that runs on your own computer: sign in, drop your reports, and see every test
across labs against its reference limits. Results and the PDFs themselves are kept in Postgres.
Labs read today: LABETO, TEST IT Lab, Affidea and J. M. Chau.
Scanned reports can be [read with OCR](docs/scans.md) and checked by hand, and other reports can be
imported as [JSON](docs/report-data.md#importing-into-the-app).

It also keeps track of [medication](docs/medication.md): what each person takes, what is left on
each prescription, when to go to the pharmacy, the message to send it, and the table to take to a
doctor.

## Run it

You need [Node](https://nodejs.org) 22 or later and [Docker](https://www.docker.com) (Docker
Desktop on Windows).

```sh
npm install
npm run setup              # writes .env and starts Postgres
npm run user -- add ana    # asks for a password (14 characters or more; then `npm run user -- totp ana` sets up two-factor sign-in)
npm start                  # http://localhost:6074
```

There is no sign-up page: users are created with `npm run user`. `npm run user -- password <name>`
sets a new password and signs that user out everywhere.

Optional: [OCR programs](docs/scans.md#what-the-server-needs) for scanned reports, and
[email alerts](docs/alerts.md).

Already have a Postgres? Run `npm run setup -- --no-docker`, then set `DATABASE_URL` in `.env`.

## Keep your data safe

- **Copy `GOTA_FILE_KEY` from `.env` into your password manager.** The PDFs in the database are
  encrypted with it. Lose it and they cannot be opened.
- Results and names are *not* encrypted inside the database (medication is). Turn on disk encryption (BitLocker).
- The app answers only on this computer. Do not expose it to a network without HTTPS.

Back up (the file holds health data, so store it somewhere private) and restore:

```sh
npm run backup                       # backups/gota-<date>-<time>.gotabk, encrypted
npm run restore -- --verify <file>   # checks a backup in a scratch schema, touches nothing real
npm run restore -- <file>            # into an EMPTY database only
```

It needs `GOTA_BACKUP_KEY` in `.env` (`npm run setup` writes it; for an older `.env`, how to add it is in
[docs/backup.md](docs/backup.md)). Keep it apart from `GOTA_FILE_KEY`.

## Work on it

```sh
npm run dev   # like npm start, but restarts when you change the code
npm test
```

`npm run dev` watches the server, the parsers and the pages; refresh the browser to see a change. A
new migration is applied at the next restart. In Claude Code, the `start-services` agent starts
Postgres if needed and then this, and `stop-services` stops the app.

The server tests are skipped unless `TEST_DATABASE_URL` is set. Each test file works in its own
schema (`gota_…_test`) and drops it afterwards, never touching `public`, but use a database kept for
tests anyway.

| Folder | What |
| --- | --- |
| `apps/parsers` | PDF to JSON, one file per lab ([guide](apps/parsers/README.md)) |
| `apps/server` | HTTP API, login, Postgres, encrypted files. Settings are in `src/config.js` |
| `apps/web` | The pages: plain JavaScript, no build step |

See [the product brief](docs/product-brief.md), [storage and security](docs/storage-and-security.md)
and [TODO.md](TODO.md).
