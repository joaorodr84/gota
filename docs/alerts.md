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

## What is in the mail

Counts and dates only. No person, medicine or prescription number: mail is kept on other people's
servers and shows on locked screens. It is sent every day while something is due.

## What is not there

Phone notifications and text messages: they need a paid service or an app. The calendar export
covers the phone. The computer running the command has to be on at that time.
