# Email alerts

Optional. Gota can mail you when something in your medication is due: a visit to the pharmacy, a
prescription to renew, or one about to expire. The calendar file (Medication, To do) does the same
without a mail server, and your phone's calendar then does the alerting.

## Setting it up

1. Add to `.env` (ignored by git), with your mail provider's values:

   ```text
   GOTA_SMTP_URL=smtps://user%40example.com:app-password@smtp.example.com:465
   GOTA_ALERT_FROM=user@example.com
   ```

   Gmail and Outlook need an **app password**, not your normal one. `@` in the user name is
   written `%40`.
2. Try it without sending: `npm run alerts -- <your-gota-user> <your-email> --dry-run`
3. Run it once a day. Linux or macOS, in `crontab -e`:

   ```text
   0 9 * * * cd /path/to/gota && npm run alerts -- <user> <email>
   ```

   Windows: a Task Scheduler task that runs the same `npm` command in the Gota folder.

Add `--en` for English.

## On the hosted server

The laptop steps above still work. On a host the run is scheduled like the backup is, by the host's
own cron, and it leaves a trace so a run that did not happen can be seen.

**Which schedule: the platform's cron job, or the VPS's cron. Not a container that sleeps.** A
container that loops and waits is a program whose only job is to be quietly dead one day, and nothing
would say so. A cron job is started fresh each time and has a log and a failure notice.

1. Mail settings, as **secrets** of the job (never in git or the image; [secrets.md](secrets.md)):
   `GOTA_SMTP_URL`, `GOTA_ALERT_FROM`, and who gets what, in one variable instead of on the command
   line, where it would show in a log:

   ```text
   GOTA_ALERT_TO=ana=ana@example.com,rui=rui@example.org
   ```

   Each pair is a Gota user name and the address its mail goes to. The mail server is a provider in
   the EU, like the others (hosting-plan.md).
2. Try it: `node apps/server/bin/alerts.js --all --dry-run` prints what would be sent and records
   nothing (it prints addresses, so only at a terminal).
3. Schedule it once a day, at 09:00:
   - platform: a cron job running `node apps/server/bin/alerts.js --all` in the server image, with
     the same variables as the server plus the three above;
   - VPS: `0 9 * * * cd /srv/gota && docker compose -f docker-compose.prod.yml --env-file prod.env run --rm server node apps/server/bin/alerts.js --all`.
4. Set `GOTA_ALERT_TO` on the **server** too. It is how the server knows mail is expected.

### A missed run is visible

- Each run records when it last **succeeded**, or the error code if it failed (a code such as
  `ECONNREFUSED`, never an address or a name). Starting the server counts as a first success, so a
  schedule that never runs also shows after a day and a half.
- If there is no success for **36 hours**, everyone who signs in sees a red banner: *the alert emails
  have not been sent for more than a day and a half*. The people it was meant for are the ones who
  see it, in the place they look.
- `node apps/server/bin/alerts.js --status` exits 1 when it is late and says why, for a monitor on
  the host to call (docs/monitoring.md).
- A run in which any address fails exits 1, so the platform's or cron's own failure notice fires as
  well.
- The output of a run is counts only: *3 sent, 1 with nothing due, 0 failed*.

## What is in the mail

Counts and dates only. No person, medicine or prescription number: mail is kept on other people's
servers and shows on locked screens. It is sent every day while something is due.

## What is not there

Phone notifications and text messages: they need a paid service or an app. The calendar export
covers the phone. A missed run is seen by the banner and by `--status`, not by a message to the
phone: if a failure notice from the host (email, or the platform's app) is wanted, that is the host's.
