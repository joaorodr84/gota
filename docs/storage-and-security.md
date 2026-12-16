# Where the data is kept, and how it is protected

## The choice

Postgres, holding results, people, users and the PDF files. A local encrypted SQLite file was
proposed first; the owner chose Postgres, which also allows several users later. It runs on the
same computer as the app (`docker-compose.yml`), listening on `127.0.0.1` only.

## Tables

`apps/server/migrations` is the definition. In short: `app_user`, `session`, `person`, `report`,
`report_file` (the PDF), `result`, `person.sealed` (who they are), and `reference_range` (every limit a lab has printed, dated,
kept even when its report is deleted).

Flags are computed when shown, so changing the chosen reference never rewrites results.

## What protects it

| Risk | Protection |
| --- | --- |
| Another person using the app | Login; passwords of 14 characters or more, hashed with scrypt; a second factor (an authenticator app code, or a one-use recovery code) for every account when `GOTA_REQUIRE_TOTP=1`; no sign-up, accounts are made only with `npm run user`; five wrong attempts lock a name, and twenty lock an address, for 15 minutes, kept in the database, and **asking for the password again** (changing it, deleting the account) is counted by the same lock; each user sees only their own people |
| Another website or device reaching it | `Host` header checked against `GOTA_ALLOWED_HOSTS` (421 otherwise); session cookie is HttpOnly, SameSite=Strict and, on the host, Secure; every change needs a header other sites cannot send; HTTPS only, with HSTS from the proxy; a content security policy that allows nothing from other origins, no framing, no sniffing, no referrer, same-origin opener and resource policies; on a laptop it still listens on `127.0.0.1` only |
| Malicious text in a PDF | The page builds elements, never markup, and allows no inline or external code |
| A stolen database dump | PDFs are AES-256-GCM encrypted with a key kept outside the database; passwords and sessions are stored only as hashes |
| A stolen computer | Disk encryption (BitLocker). Gota does not do this for you |

**What is not encrypted:** results, report dates and laboratories, and the file names of reports are plain
columns, so they can be queried and compared in SQL. A person's name, date of birth and beneficiary
number are sealed (below), and so are the PDFs and the medication data. Results with no name on
them say much less than results with one, but a database dump must still be treated as health data.

## Who a person is (GOTA-97, 16 December 2026)

`person.sealed` holds a person's name, date of birth and beneficiary number as one AES-256-GCM value,
tied to the user and the person (`user:person:identity`) like the medication data. The plain
columns of the same names are emptied. The owner chose this on 16 December 2026, after the first
security review had listed the plain columns as accepted.

- **What it costs.** The database can no longer sort or search by name, so the app opens a user's
  people and sorts them in Portuguese order itself (`src/person-store.js`), and a report is matched to
  a person on the opened values. A household has a handful of people, so this is cheap; it would
  not suit thousands.
- **Moving the old values.** Migration 009 only adds the column. When the server starts it seals
  every person that is still plain, in one transaction, reading each back under the key before the
  plain values are cleared, and does nothing if there is nothing left. A person that has not been
  sealed yet is still read from its plain columns, so there is no moment when the app cannot read.
- **Dropping the plain columns** is a later release, once nothing could need them: `name` already
  allows null, and a release only adds (docs/deploy.md).
- **Rotating the key** re-seals these values too (`npm run rekey`, "person identities").
- **Still readable without the key:** the id and the owner of each person, which reports and
  results belong to whom, and every result. The report file name can hold a name if the lab put
  one in it; reports are named by the file that was uploaded.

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

## Security review (GOTA-87, 15 December 2026)

A manual pass by the author of the code, read line by line, over: sign-in, sessions, the two-factor
step, the Host and cookie checks, the headers, every route that takes an id, uploads and their
limits, the SQL, the static files, the logs, the export and deletion, and the Docker and workflow
files. **It was not run against staging** (none exists yet) and **not by anyone but the author**:
treat it as a first pass, and repeat it on staging with the real proxy in front before the first
outside user. The `/security-review` command was not used: it reviews a diff, and the diff of this
task is only the fixes below.

**What held up** (and the test that holds it):

| Area | Finding |
| --- | --- |
| Authorization | Every route that takes an id reaches its row through `ownPerson`, `ownReport` or `ownRecord`, which join to the signed-in user; someone else's id is a 404. The SQL that interpolates a table name uses names from a fixed list, never from the request. Other values are parameters. |
| Sign-in | Same answer for an unknown name and a wrong password, with a decoy hash so the time matches; the second factor is asked only after the password is right; a used code cannot be used again; sessions and recovery codes are stored hashed; a new password signs out the other browsers. |
| Cross-site | SameSite=Strict, plus the `x-gota` header on everything but GET, plus the Host check. The only GETs with an effect are downloads. |
| Files | The static list is fixed at start-up, so no path becomes a file path. Upload sizes, pages, time and concurrency are limited. |
| Logs and errors | No health data, tested with invented names. A 500 says nothing about the cause. |

**Found and fixed in this task:**

1. **A stolen session could guess the password.** Changing the password and deleting the account both
   ask for the password, and neither counted a wrong try, so someone holding a signed-in browser
   could try guesses at the speed of the hash with no lock (GOTA-83 added the second route). Both now
   use the lock of the sign-in form (`src/login-lock.js`), under the user's name. Test:
   `account.test.js`. The cost: someone holding a session can also lock the owner out for 15
   minutes, which they could already do at the sign-in form.
2. **A missing header.** `Cross-Origin-Opener-Policy: same-origin` added. Test: `health.test.js`,
   which now checks every header on a health answer, a refused Host, a file and an API answer.

**Found and accepted:**

- **Results, report dates, laboratories and report file names are plain columns.** A copied database
  exposes them without the key, tied to a person id but not to a name (GOTA-97 sealed the name, birth
  date and beneficiary number). They stay plain because results are compared across reports and
  charted in SQL; sealing them would mean opening every one for each comparison.
- **Sessions last 7 days without being renewed** and there is no screen listing them. A lost laptop
  is handled by changing the password, which ends every session.
- **The database connection is as the URL says.** On a platform's private network it is fine. If
  the database is reached over the public internet, put `?sslmode=require` in `DATABASE_URL`
  (the `pg` driver reads it); a connection without it is in clear text.
- **An attacker who can make many addresses** (a botnet) is held back by the per-name lock of 5, not
  by the per-address one. A name that is guessed against stays locked as long as it is attacked.
- **Two-factor secrets are sealed under the same key as the PDFs.** One key, one place to protect.

**Not covered:** the proxy and platform in front (certificates, their dashboards, who can log in
there: use two-factor on the platform account and on GitHub, which holds the deploy key); denial of
service beyond the limits in `src/limits.js`; and anything in a dependency that `npm audit` and
Trivy do not know ([updates.md](updates.md)).

## Before it goes anywhere else

Serving it to other devices needs HTTPS (`GOTA_SECURE_COOKIES=1`, `GOTA_ALLOWED_HOSTS`) and a
fresh look at this page. The login lock is kept in the database, so a restart does not clear it. The address is the connection's own, or the last X-Forwarded-For entry when the connection comes from a range in `GOTA_TRUSTED_PROXIES`.

## Other people's data

Health data is a special category under the GDPR (article 9). Keeping your own, or your
household's, for personal use is very different from keeping it for others: ask each adult for
their agreement, and get advice before this serves anyone outside that circle.
