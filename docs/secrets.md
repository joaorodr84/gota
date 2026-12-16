# Secrets and the file key

Three secrets keep Gota's data safe. None is ever in git, in the image or in a message.

| Secret | What it protects | If it leaks | If it is lost |
| --- | --- | --- | --- |
| `GOTA_FILE_KEY` | Every stored PDF, every medication record, each person's name, birth date and beneficiary number, health service numbers, second-factor secrets | Whoever also gets a copy of the database can read all of it. Rotate with `npm run rekey` at once | **Every sealed value is gone for good.** There is no recovery |
| `GOTA_BACKUP_KEY` | The encrypted backup files (see [backup.md](backup.md)) | Anyone with a backup file can read its non-sealed data. Make a new key; older files still need the old one | Backups made with it cannot be opened. Keep it as carefully as the file key |
| `POSTGRES_PASSWORD` | Access to the database | Change it in Postgres and in the host's settings, restart. Nothing is re-sealed | Reset it the same way; the data is intact |
| `GOTA_SMTP_URL` (mail password, GOTA-82) | Sending alerts | Change it at the mail provider | Same |

## Where they live

- **On the platform (the chosen host):** as the platform's own secret variables for the server
  service, set by the owner in its dashboard. They are not in the repository, not in the build and
  not in the image: `Dockerfile` carries none, and a test says so.
- **On a VPS (the fallback):** in `prod.env`, next to `docker-compose.prod.yml`, readable only by
  the account that runs Docker: `chmod 600 prod.env`, owned by that account. `prod.env` is ignored
  by git and by the image. Check with `ls -l prod.env`: it must read `-rw-------`.
- **On the owner's computer:** `.env`, written by `npm run setup` with mode 600, ignored by git.

## Who holds a copy

Decided on 15 December 2026 (see [hosting-plan.md](hosting-plan.md)): the owner, and nobody else.

1. The owner's password manager.
2. A printed copy kept at home, not in the same place as a backup of the database.

The backup dump never contains the key and the key is never stored with it (GOTA-76): a stolen dump
is then only sealed data. After any change of the key, both copies are updated **before** the old
one is thrown away.

## Changing the file key: `npm run rekey`

Do this when the key may have leaked, when someone who had it should no longer, or once as a
rehearsal on invented data. It re-seals every sealed value under a new key in one transaction and
reads everything back with the new key before it commits. If any value does not open, nothing is
changed.

1. Make a backup first, and check the current key works: `npm run rekey -- --check`. It opens
   every sealed value, prints how many of each kind there are, and changes nothing.
2. Make the new key: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   Save it in the password manager and on paper **now**. Do not go on until both are done.
3. Stop the server (it holds the old key in memory and would write new records under it).
4. Run `npm run rekey`. It asks for the new key with nothing shown on screen, or reads
   `GOTA_NEW_FILE_KEY` from the environment. Never put the key on the command line.
5. Put the new key where `GOTA_FILE_KEY` is kept (platform variable, `prod.env` or `.env`), start
   the server, run `npm run rekey -- --check` once more, and open a report and a medicine in the app.
6. **Keep the old key** for as long as you keep any backup made before the change: those backups
   are sealed under it. Delete it only when the last of them is deleted.

Sessions and passwords are not affected. People signed in stay signed in.

What is re-sealed is listed at the top of
[apps/server/src/rekey.js](../apps/server/src/rekey.js). A test counts the database's binary
columns, so a new sealed column that is not added there fails the tests.
