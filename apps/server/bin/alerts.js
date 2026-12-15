// npm run alerts -- --all [--en]              mails every address in GOTA_ALERT_TO: the scheduled run
// npm run alerts -- <user> <email> [--en]     mails one address, for a try by hand
// npm run alerts -- --status                  exits 1 if no run has succeeded for 36 hours
// Add --dry-run to print the mail instead of sending it (nothing is recorded). The mail server comes
// from GOTA_SMTP_URL, and docs/alerts.md says how to schedule the run and what the mail holds.
import nodemailer from 'nodemailer';
import { JOB, parseTargets, runAlerts } from '../src/alerts-job.js';
import { loadConfig } from '../src/config.js';
import { createPool, migrate } from '../src/db.js';
import { jobStatus, LATE_AFTER_HOURS } from '../src/job-runs.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const language = args.includes('--en') ? 'en' : 'pt';
const [rawName, to] = args.filter((a) => !a.startsWith('--'));
const usage = 'Usage: npm run alerts -- --all | <user> <email> | --status   [--en] [--dry-run]';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  await migrate(pool);
  if (args.includes('--status')) {
    const status = await jobStatus(pool, JOB);
    if (status.hours === null && !status.late) {
      console.log('Alert mail has not been expected yet: no run is recorded.');
    } else if (status.late) {
      console.error(`Alert mail is late: ${status.hours === null ? 'no success is recorded' : `the last success was ${status.hours} hours ago`} (limit ${LATE_AFTER_HOURS}).${status.error ? ` Last error: ${status.error}` : ''}`);
      process.exitCode = 1;
    } else {
      console.log(`Alert mail last succeeded ${status.hours} hours ago.`);
    }
  } else {
    const all = args.includes('--all');
    if (!all && (!rawName || !to?.includes('@'))) {
      console.error(usage);
      process.exit(2);
    }
    const targets = all ? parseTargets(config.alertTo) : parseTargets(`${rawName}=${to}`);
    const smtp = process.env.GOTA_SMTP_URL;
    if (!dryRun && !smtp) {
      console.error('GOTA_SMTP_URL is not set. See docs/alerts.md, or try --dry-run.');
      process.exit(2);
    }
    const transport = dryRun ? null : nodemailer.createTransport(smtp);
    const send = dryRun
      ? async (address, mail) => console.log(`To: ${address}\nSubject: ${mail.subject}\n\n${mail.text}`)
      : (address, mail) => transport.sendMail({ from: process.env.GOTA_ALERT_FROM ?? address, to: address, ...mail });
    const counts = await runAlerts({ pool, config, targets, language, dryRun, send });
    // Counts only: this goes to a scheduler's log, and a log is not the place for an address.
    console.log(`Alerts: ${counts.sent} sent, ${counts.nothing} with nothing due, ${counts.failed} failed.`);
    if (counts.failed > 0) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
