# Hosting Gota

Decided on 15 December 2026: Gota will be hosted. This page is the plan; the tasks are in
[TODO.md](../TODO.md) under "Hosting", GOTA-68 to GOTA-87.

## What changes

Today one computer runs the server and the database, listening on `127.0.0.1`, and the owner is
the only user. Hosted, the server is on the internet, so everything that was protected by "nobody
else can reach it" now needs its own protection. The data is health data (GDPR article 9), so a
mistake costs more than it would in an ordinary app.

## Design in one picture

```text
internet --HTTPS--> Caddy --> Gota server (Node, no framework) --> Postgres
                      |                 |                            |
              certificates     PDFs and medication sealed      not published on
                               with GOTA_FILE_KEY              any port; encrypted
                                                               backups go off-host
```

Kept from today: one small Node server, no build step, parsers that run without AI, Postgres.
Not copied from Watchr: NestJS, Angular, Prisma, Sentry. They would add weight and, for Sentry,
send health data to a third party.

## Order

1. **Decide** (GOTA-68). Host, country, who may have an account, legal basis. Nothing else starts
   before this, because the host picks the backup and proxy choices.
2. **Package** (GOTA-69, 70, 71). Image, health check, production compose file. This can be run
   on the owner's computer first, with no public address.
3. **Protect** (GOTA-72, 73, 74, 75). HTTPS and headers, a sign-in lock that survives a restart,
   closed registration with two-factor sign-in, secrets and key rotation. **Nothing goes on the
   internet before these four.**
4. **Keep safe** (GOTA-59, 76). Backups off the host, with a restore that has been tried.
5. **Staging and delivery** (GOTA-78, 79, 80). Tests on every push, deploy from `main`, a copy
   with invented data only.
6. **Look after it** (GOTA-77, 81, 82, 85). Limits, logs without health data, uptime and backup
   alerts, scheduled reminders, a runbook.
7. **Owe the users** (GOTA-83, 84). Export and delete an account, a privacy notice, an impact
   assessment, a breach procedure.
8. **Check** (GOTA-86, 87). Update routine, then a security review on staging before the first
   outside user.
9. Then GOTA-56, the installable web app, which needs the HTTPS address.

## Open questions for the owner (GOTA-68)

| Question | Why it matters |
| --- | --- |
| Whose data will it hold: the household only, or other people? | Other people means the owner becomes a controller of their health data, with duties to them. Get advice first. |
| Which host and country? | Staying in the EU keeps the GDPR simple. A small VPS gives control; a platform such as Railway is easier but holds the data and the key's environment. |
| Is the provider allowed to see the data? | Sealed columns protect a copied database, not a host that can read the running server's memory. |
| Who holds the second copy of `GOTA_FILE_KEY`? | Losing it loses every PDF and all medication records. |
| Is it acceptable that the data leaves the home? | It cannot be undone once copies exist. A private network (VPN) is the middle option if the answer is not yet. |

## What stays true

The rules in [CLAUDE.md](../CLAUDE.md) hold on the host as on a laptop: no real data in the
repository, staging holds invented data only, a parser that cannot read a line says so.
[storage-and-security.md](storage-and-security.md) is updated by GOTA-87, not before.
