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
| Another person using the app | Login; passwords hashed with scrypt; five wrong attempts lock a name for 15 minutes; each user sees only their own people |
| Another website or device reaching it | Listens on `127.0.0.1`; `Host` header checked; session cookie is HttpOnly and SameSite=Strict; changes need a header other sites cannot send |
| Malicious text in a PDF | The page builds elements, never markup, and allows no inline or external code |
| A stolen database dump | PDFs are AES-256-GCM encrypted with a key kept outside the database; passwords and sessions are stored only as hashes |
| A stolen computer | Disk encryption (BitLocker). Gota does not do this for you |

**What is not encrypted:** names, birth dates, results and file names are plain columns, so they can
be queried. A database dump must be treated as health data.

## Before it goes anywhere else

Serving it to other devices needs HTTPS (`GOTA_SECURE_COOKIES=1`, `GOTA_ALLOWED_HOSTS`) and a
fresh look at this page. The login lock is kept in memory, so it resets when the server restarts.

## Other people's data

Health data is a special category under the GDPR (article 9). Keeping your own, or your
household's, for personal use is very different from keeping it for others: ask each adult for
their agreement, and get advice before this serves anyone outside that circle.
