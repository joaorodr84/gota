# Logs, uptime and alerts

## What the server logs

One line of JSON for each request, to standard output (the platform or `docker compose logs` keeps
it; the compose file rotates it at 5 files of 10 MB):

```json
{"t":"2026-12-15T09:12:03.411Z","id":"3f9a1c07b2de","method":"GET","route":"GET /api/people/:id/history","status":200,"ms":18}
```

| In the line | Why |
| --- | --- |
| `id` | Also sent back as the `x-request-id` header, so a person who sees an error can quote it and the line is found. Made by the server; one a client sends is ignored |
| `route` | The route's pattern, with `:id` in it. Never the path |
| `status`, `ms` | What happened, and how long it took |
| `error` | The error's code (`wrong_login`, `too_large`), when there is one |
| `aborted` | The client went away before the answer was sent |

**Never in any log:** user names, person names, results, medicine names, file names, the path and
its numbers, the query, any header or cookie, any body, the client address. The message of an
unexpected error is not logged either, only its code. A test sends invented names in every one of
those places and fails if any reaches a log.
`/health` is not logged: it is asked every few seconds and says nothing.

The address is left out because it identifies a person. The sign-in lock keeps one for fifteen
minutes in the database ([storage-and-security.md](storage-and-security.md)); the log does not.

## Error trackers: decided, no

No third-party error tracker (Sentry and the like) is used. Its reports carry stack frames, request
details and variable values, and for a health app that is data sent to a third party.
Watchr, whose design Gota partly followed, uses one; Gota does not. What to look at instead:
the error line in the log (`error`, `failed`), the `id`, and the code. If that is ever not enough, add
more fields to the line one at a time, each checked against the list above, rather than a tool that
collects everything.

## Alerts

A scheduled GitHub Actions workflow, [uptime.yml](../.github/workflows/uptime.yml), watches from
outside the host every 10 minutes. A failed run is the alert.

| It fails when | Which means |
| --- | --- |
| `/health` does not answer 200 in 20 seconds, twice | The site or its database is down |
| The certificate has less than 14 days left | Caddy cannot renew it |
| The newest backup is over 36 hours old, or there is none | `backup:send` failed or stopped being run (docs/backup.md) |

A **failed backup** itself exits 1 with its reason on the job that ran it (the platform's cron, or
cron on the VPS); the platform's or the host's own failure notice is the first alert and the
36-hour check is the second, for the case where nothing ran at all.

### Switching it on

1. Repository variable `GOTA_URL` = `https://the-domain` (no slash at the end).
2. For the backup check: variable `GOTA_BACKUP_CHECK` = `1`; variables `GOTA_BACKUP_S3_ENDPOINT`,
   `_BUCKET`, `_REGION` (and `_PREFIX`); secrets `GOTA_BACKUP_LIST_ACCESS_KEY` and
   `GOTA_BACKUP_LIST_SECRET_KEY`, made for the purpose with the right to **list that bucket and
   nothing else**.
3. In GitHub, Settings, Notifications: Actions, "Send notifications for failed workflows only", by
   email, and on the GitHub mobile app for a push to the phone. GitHub tells the account that last
   changed the schedule line, so the owner is the one to commit changes to it.
4. Try it: run the workflow from the Actions tab with a wrong `GOTA_URL` and see the email arrive.

### What it cannot do

- GitHub runs scheduled workflows when it can, sometimes minutes late, and **switches them off
  after 60 days with no push to the repository**. A quiet repository is the way this alert dies
  silently: a push now and then, or an alert on the host as well, covers it.
- It cannot see inside: a site that answers `/health` and is wrong in some other way is not noticed.
- The repository is public, so its run logs are too. The address and storage names are masked
  before anything is printed; nothing else about the app is in them.
- `GOTA_URL` and the storage names sit in a public repository's settings only as masked variables,
  but the domain is public anyway once the site is on the internet.
