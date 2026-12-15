# Where the data is kept, and how it is protected

## The choice

Postgres, holding results, people, users and the PDF files. A local encrypted SQLite file was
proposed first; the owner chose Postgres, which also allows several users later. It runs on the
same computer as the app (`docker-compose.yml`), listening on `127.0.0.1` only.

## Tables

`apps/server/migrations` is the definition. In short: `app_user`, `session`, `person`, `report`,
`report_file` (the PDF), `result`, and `reference_range` (every limit a lab has printed, dated,
kept even when its report is deleted).

Flags are computed when shown, so changing the chosen reference never rewrites results.

## What protects it

| Risk | Protection |
| --- | --- |
| Another person using the app | Login; passwords of 14 characters or more, hashed with scrypt; a second factor (an authenticator app code, or a one-use recovery code) for every account when `GOTA_REQUIRE_TOTP=1`; no sign-up, accounts are made only with `npm run user`; five wrong attempts lock a name, and twenty lock an address, for 15 minutes, kept in the database; each user sees only their own people |
| Another website or device reaching it | Listens on `127.0.0.1`; `Host` header checked; session cookie is HttpOnly and SameSite=Strict; changes need a header other sites cannot send |
| Malicious text in a PDF | The page builds elements, never markup, and allows no inline or external code |
| A stolen database dump | PDFs are AES-256-GCM encrypted with a key kept outside the database; passwords and sessions are stored only as hashes |
| A stolen computer | Disk encryption (BitLocker). Gota does not do this for you |

**What is not encrypted:** names, birth dates, results and file names are plain columns, so they can
be queried (medication data is encrypted, see below). A database dump must be treated as health data.

## Medication data (decided 15 December 2026)

A list of medicines can reveal a diagnosis, and the two codes on a prescription guide are enough
for a pharmacy to dispense it. So, unlike lab results, **all of it is encrypted in the database**.

| Table | What is sealed |
| --- | --- |
| `medicine` | The whole record: name, brand, strength, purpose, notes, schedule, units at home |
| `prescription` | The whole record, including the access and option codes, and the guide's PDF |
| `visit` | The date and what was collected |
| `person_private` | The health service number |

What stays readable in a dump: row ids, and which person each row belongs to.

The key is `GOTA_FILE_KEY`, the one that already encrypts the PDFs, so there is still only one
secret to keep safe. **Losing it now loses the medication records too**, not only the PDFs. Each
value is tied to its account, person and table, so a row copied elsewhere does not open.

The server can still read everything while it runs: this protects a copied database, not a
computer someone else controls.

The data export contains medicines, prescriptions, visits and the health service number, and **not** the access code, the
option code or the PDFs.

## Leaving: export and deletion (GOTA-83)

On the account page a user can **download everything** (`GET /api/me/export`, one JSON file:
the account's settings, every person with their reports, results, reference ranges, original PDFs
and medication) and **delete the account** (`DELETE /api/me`). The file says in its own `notes` what
it leaves out: the prescriptions' access and option codes and the guide PDFs that print them (they
would let whoever holds the file collect the medicine), and the password, two-factor secret and
recovery codes.

Deleting asks for the user name typed and the password again, so a browser left signed in cannot
erase a household's records. The second factor is not asked again: someone who lost the device is
exactly who may want out. It is one `delete from app_user`; every table points to the user, or to a
person of the user, with `on delete cascade`. `test/account.test.js` fails if a new table does
not, and proves that a deletion removes one row from every table of the user and none of another's.

**When it leaves the backups.** The live database is clean at once. A backup made before the
deletion still holds the data until it is pruned, so it is gone from every backup **within
`GOTA_BACKUP_KEEP_DAYS` days (default 30)**; the screen says 30, so change both together. Two
things can make it longer, and are the owner's to watch: an object-versioning or retention lock on
the storage bucket (`docs/backup.md`), and a copy of a backup kept by hand. Restoring an older
backup brings a deleted account back: after any restore, delete again whoever asked to be deleted
since that backup.

Not a power the app gives to anyone but the user: there is no admin who can read or delete another
account through it.

## Before it goes anywhere else

Serving it to other devices needs HTTPS (`GOTA_SECURE_COOKIES=1`, `GOTA_ALLOWED_HOSTS`) and a
fresh look at this page. The login lock is kept in the database, so a restart does not clear it. The address is the connection's own, or the last X-Forwarded-For entry when the connection comes from a range in `GOTA_TRUSTED_PROXIES`.

## Other people's data

Health data is a special category under the GDPR (article 9). Keeping your own, or your
household's, for personal use is very different from keeping it for others: ask each adult for
their agreement, and get advice before this serves anyone outside that circle.
