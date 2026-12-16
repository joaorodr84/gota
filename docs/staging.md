# Staging

A second deployment, separate from production, where each release is tried before it reaches
`main`. **It holds invented data only. Real data never goes in, and nothing goes from production
into it.** The staging site shows a red banner on every screen so nobody takes it for the real one.

## What is separate

| | Production | Staging |
| --- | --- | --- |
| Host (platform environment or VPS) | its own | its own: never the same machine's database |
| Database | its own | its own |
| `GOTA_FILE_KEY`, `GOTA_BACKUP_KEY`, `POSTGRES_PASSWORD` | its own | **different values**, made for staging |
| `GOTA_ENVIRONMENT` | `production` | `staging` |
| Accounts | the household's | `staging-ana`, `staging-rui`, invented |
| Deploys from | `main`, after CI | `develop`, after CI |
| Backups | off-site, tested monthly | none: it can be rebuilt from the seed |

A staging key that is also the production key would let a production backup be opened in staging.
Make a new one: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## The locks against real data reaching staging

1. **A database belongs to one environment.** The first server to start on a database records its
   `GOTA_ENVIRONMENT` in it. A server of another environment refuses to start on that database,
   with `This database belongs to staging, and this server is production`. A production server
   pointed at the staging database by mistake, or the reverse, stops there.
2. **A backup knows where it came from.** Its header names the environment, and a restore refuses a
   file from another one: `This backup comes from production and this is staging`. There is no
   flag to override it. Backups made before this check count as production.
3. **The seed only runs in staging**, on a database marked staging, and only if it has no users.
4. **Different keys** (above): even a copied production file would not open.
5. **The banner**, and this page: the people are told.

None of this can stop a person from typing a real report into staging by hand. Don't.

## The developer's own computer is `production` on purpose

`GOTA_ENVIRONMENT` is not set in the developer's `.env`, and unset means `production`, so the local
database is claimed as production by the first server that met it. That is kept, decided on
16 December 2026 (GOTA-98): the local database holds the owner's real data, and it is the data that
would one day be moved to a host. A backup of it carries `production` in its header, so it restores
into a hosted production database with no override, and it is refused by staging, which is what
keeps real data out of staging. Marking it `development` would make that move need an override and
would add nothing the staging lock does not already do. The cost: the local app shows no
environment banner. Tests and `npm run seed:staging` use their own schemas or databases and are
not affected. If this is ever reversed, change `GOTA_ENVIRONMENT` in `.env` **and** the one row of
the `instance` table, after a backup; changing only `.env` makes the server refuse to start.

## Setting it up

1. Create the second environment on the chosen host (a new platform environment with its own
   Postgres, or a second checkout on the VPS with `staging.env`). Give it its own variables:
   `GOTA_ENVIRONMENT=staging`, `GOTA_FILE_KEY`, `GOTA_BACKUP_KEY`, `POSTGRES_PASSWORD`,
   `GOTA_DOMAIN` (a different name, e.g. `staging.` before the production one), and
   `GOTA_REQUIRE_TOTP=1` as in production, so sign-in is tried the way it will be used.
   On a VPS that shares a machine with another stack, `GOTA_HTTP_PORT` and `GOTA_HTTPS_PORT` change
   the proxy's ports, and `docker compose -p gota-staging` keeps the volumes apart.
2. Start it once (it claims its database), then seed it:
   `GOTA_STAGING_PASSWORD=<an invented password, 14+ characters> npm run seed:staging`
   (on the host, inside the server container: `node apps/server/bin/seed-staging.js`).
   It makes two accounts, three reports for one invented person, a medicine, a prescription and a
   second person, through the app's own routes, and prints each account's two-factor secret and
   recovery codes once. They are invented too: write them wherever the testers can find them.
3. Deploys: `.github/workflows/deploy.yml` deploys `develop` to staging after CI passes, once the
   variables `GOTA_STAGING_HOST`, `GOTA_STAGING_USER`, `GOTA_STAGING_PATH`, `GOTA_STAGING_HOSTKEY`
   and the secret `GOTA_STAGING_KEY` are set. A platform deploys from the `develop` branch for itself.

## Using it

Before `npm run release`: wait for staging to deploy `develop`, sign in, look at the results page,
upload an invented report, open the medication page, and read the deploy log. Rehearse the
procedures of the runbook here first (GOTA-85): a deploy, a rollback with a deliberately broken
image, a restore of a backup made from staging, a key rotation with `npm run rekey`.

To start again from nothing: drop staging's database, start the server, run the seed.
