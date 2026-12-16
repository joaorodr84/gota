# Hosting Gota

Decided on 15 December 2026: Gota will be hosted. **Status, 16 December 2026: prepared, not hosted.**
All the code and documents for it are done and tested (GOTA-59, 68 to 87) and the development
version is what is used for now. No host is chosen and nothing is deployed. "To host it" below is
what is left, and it is the owner's. This page is the plan; the tasks are in [TODO.md](../TODO.md)
under "Hosting", GOTA-68 to GOTA-87.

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

1. **Decide** (GOTA-68, done). Host, country, who may have an account, legal basis: see
   "Decisions" below. The host picks the backup and proxy choices.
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

## Decisions (GOTA-68, 15 December 2026)

| Question | Decision | What follows from it |
| --- | --- | --- |
| Whose data will it hold? | The household only: people the owner knows, added by hand with `npm run user -- add`. No sign-up for anyone else. | GOTA-74 keeps registration closed and tests it. Opening the app to anyone else is a new decision: the owner would become a controller of their health data, so get advice first. |
| Which host and country? | An EU platform (Railway or similar), in an EU region. Data stays in the EU. | The platform terminates HTTPS and runs the containers, so GOTA-71 (compose file) and GOTA-72 (Caddy) are reworded when reached: keep the compose file for a local production-like run, and keep the headers, cookie and Host checks in the server whatever sits in front. Before the first deploy, confirm in the provider's own terms that the region is EU, that they offer a data processing agreement, and where their support staff can reach the data from. If that fails, fall back to an EU VPS. |
| Is the provider allowed to see the data? | No, but the owner accepts the limit: sealed columns protect a copied database, not a host that can read the running server's memory. | Nothing readable is kept outside the sealed columns beyond what the app needs. `GOTA_FILE_KEY` is set as a secret in the platform, never in the image (GOTA-75). |
| Who holds the second copy of `GOTA_FILE_KEY`? | The owner, offline: a password manager plus a printed copy kept at home. Nobody else. | GOTA-75 and GOTA-85 write this down. The key is backed up apart from the database dump (GOTA-76). Losing both copies loses every PDF and all medication records. |
| Is it acceptable that the data leaves the home? | Yes, for the household. | It cannot be undone once copies exist. |

### Legal basis

Stated here as the owner's reasoning, not as legal advice. Gota holds health data of the owner and
the owner's family, kept by the owner for the household's own use. That is the case the GDPR sets
aside as "purely personal or household activity" (article 2(2)(c)), and it is the basis while the
users are the household only. Two things can end it, and either one means stopping to get advice
and doing GOTA-84 in full before going on: an account for someone outside the household, or the
household's data being used for anything but the household's own care. Even where the exemption
holds, the platform is a provider that processes the data, so its terms and its data processing
agreement are checked as above, and health data is still treated as special category (article 9)
in every design choice.

### Still open

- Which exact platform and region, and whether it passes the three checks above. Decided when the
  account is made, and written here.
- The mail provider for GOTA-82 and the second provider for backups in GOTA-76, both in the EU.

## To host it

The steps that no code can do for the owner, in order. [runbook.md](runbook.md) has the detail of
each; none of it has been run on a real host yet.

1. Choose the platform and make the account. Check the EU region, the data processing agreement
   and where staff can reach data; write the answers under "Still open" above and fill the square
   brackets in [privacy.md](privacy.md).
2. Make staging on it ([staging.md](staging.md)) and **rehearse the runbook there**: a deploy, a
   rollback with a broken image, a restore, a key rotation, the first off-site backup and its check.
   Fill the "Rehearsed" column of the runbook as each is done.
3. Repeat the security review of GOTA-87 against staging with the real proxy in front
   ([storage-and-security.md](storage-and-security.md)).
4. Set branch protection on `main` and switch on Dependabot ([ci.md](ci.md), [updates.md](updates.md)).
5. Set the GitHub variables and secrets for deploy, staging, uptime and backup, and the platform's
   secrets ([runbook.md](runbook.md), procedure 1).
6. Only then put real data on the host, and only after `backup:check` has restored a backup there.

Until then, nothing in the repository needs a host: `npm run dev` and the tests are the whole
workflow, and the production compose file, the image and the workflows are run only by CI.

## What stays true

The rules in [CLAUDE.md](../CLAUDE.md) hold on the host as on a laptop: no real data in the
repository, staging holds invented data only, a parser that cannot read a line says so.
Secrets, who holds the key and how to change it: [secrets.md](secrets.md). Staging: [staging.md](staging.md).
The first security review, and what it found: [storage-and-security.md](storage-and-security.md).
Privacy notice, impact assessment and breach procedure: [privacy.md](privacy.md).
