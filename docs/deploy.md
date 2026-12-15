# Deploying and rolling back

A push to `main` is a release, and only `npm run release` moves `main` (see
[CLAUDE.md](../CLAUDE.md)). CI runs on that push ([ci.md](ci.md)); when it passes, the deploy runs.
Which deploy depends on the host chosen in [hosting-plan.md](hosting-plan.md).

## The order, on either path

1. Build the image. If it does not build, nothing has changed.
2. If there are migrations new since the last good deploy: **take a backup first**
   ([backup.md](backup.md)). If that fails, stop.
3. Run the migrations with the **new** image (`node apps/server/bin/migrate.js`), while the old
   server still runs. If one fails, stop: the old version is still serving.
4. Replace the server and wait for `/health` (200 only when the database answers).
5. If `/health` does not answer, start the previous image again and fail the deploy.
6. Write down what was deployed.

## A platform that deploys from `main` (the chosen path)

Set the platform's **pre-deploy command** to `node apps/server/bin/migrate.js`, its **health check**
to `/health`, and let it keep the old deployment when the new one is not healthy (steps 3 to 5).
The platform's own deploy history is the record, and rolling back is its "redeploy the previous
deployment". Take the backup of step 2 by running `backup:send` from the platform before a release
that adds a migration. Settled when the account is made.

## A VPS (the fallback): `scripts/deploy.mjs`

On the host: the repository checked out, `prod.env` beside it, Docker running.

```sh
node scripts/deploy.mjs                       # deploy the checked-out commit
node scripts/deploy.mjs --rollback            # start the previous successful version again
node scripts/deploy.mjs --skip-backup         # knowingly, when new migrations are in and a backup cannot be made
node scripts/deploy.mjs --allow-irreversible  # see below
```

- Each version is the image `gota:vX.Y.Z-<commit>`: `VERSION` and the commit. `deploy.log` on the
  host (not in git) lists every deploy with its tag, commit, time and result, and is what a
  rollback reads.
- `.github/workflows/deploy.yml` runs it over SSH for the commit CI just passed. It does nothing
  until `GOTA_DEPLOY_HOST` is set; the variables and the one secret it needs are listed in the file.
  The key may only run on that host: it is a way into a machine that holds health data.

## Migrations and rolling back

A rollback starts the old **code**; it does not undo migrations, and the old code must work on the
new database. So a migration in a release should only **add**: a table, a column that may be null
or has a default, an index. Removing or reshaping something is done in two releases: first stop
using it, and drop it one release later.

`deploy.mjs` enforces it: a new migration containing `drop`, `rename`, a column type change,
`set not null`, `truncate` or `delete from` stops the deploy until it is run with
`--allow-irreversible`. When a commit has such a migration its **body says so**, in these words:
"Irreversible migration: <file>, <what it removes>, <how the data is kept>". A backup that was
made just before is then the only way back, and that is why step 2 exists.

## Cutting a release: `npm run release`

```sh
npm run release -- --dry-run   # says what would move; changes nothing
npm run release                # main fast-forwards to develop, the tag vX.Y.Z is made, both pushed
```

It runs only from `develop`, with a clean tree, with `develop` pushed, and stops if the tag exists
(bump `VERSION` first) or if `main` has a commit `develop` does not (it never merges or forces).
Wait for CI to be green on `develop` first.

## Not yet checked

`scripts/deploy.mjs` has been run only against a pretend `docker` and `git`, in tests. Its first
real run, on a real host, is the real test: do it on staging first (GOTA-80), with a deliberately
broken image to see the rollback work.
