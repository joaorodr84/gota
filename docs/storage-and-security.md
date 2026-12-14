# Storing people's results, and securing them

A proposal. Nothing here is built yet (GOTA-5).

## Recommendation

A small program on your own computer, serving the web page on `127.0.0.1` only, with an
**encrypted SQLite** database (SQLCipher) outside the repository. No server on the internet.

| Option | For | Against |
| --- | --- | --- |
| Browser only, encrypted file or IndexedDB | Nothing to run | Browser storage can be cleared; querying and backups are on you |
| **Local app with encrypted SQLite** | One file, real queries, easy backup | Only on that computer; needs a program running |
| Hosted database (e.g. Postgres) | Any device, several users | Accounts, server security and legal duties for other people's health data |

Go hosted only if other people need their own access.

## Tables

| Table | Holds |
| --- | --- |
| `person` | name, birth date, sex, beneficiary number |
| `lab` | id and name |
| `report` | person, lab, collection date, report number, doctor, notes, parser version, hash of the PDF (stops double imports) |
| `result` | report, test id, value, comparator, unit, the printed value and unit, the report's own limits |
| `reference_set` | lab, the date it was first seen |
| `reference_range` | set, test id, low, high, unit, sex and age limits when the lab states them |

Flags are computed when shown, so changing the chosen reference never rewrites results.
A person is picked and confirmed at import: not every lab prints a birth date.

## Security

- The database is encrypted with a key derived from a passphrase (Argon2id). The passphrase is
  never stored. Keep a copy in a password manager: without it the data is lost.
- Disk encryption on the computer (BitLocker) as a second layer.
- Listen on `127.0.0.1` only, require a session token and check the `Host` header, so that other
  websites and other devices cannot reach the data.
- No external scripts, fonts or analytics in the page.
- No names or results in logs.
- Backups are the encrypted file, never a JSON export. Exports are unencrypted: delete them after
  use.
- Keep the imported PDFs only if needed, in an encrypted folder.

## Other people's data

Health data is a special category under the GDPR (article 9). Keeping your own, or your
household's, for personal use is very different from keeping it for others: ask each adult for
their agreement, and get advice before this serves anyone outside that circle.
