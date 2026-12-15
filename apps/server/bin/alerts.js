// npm run alerts -- <user> <email> [--en] [--dry-run]
// Mails <email> when something in <user>'s medication is due. Run it once a day, from cron or the
// Windows task scheduler. The mail server comes from GOTA_SMTP_URL; see docs/alerts.md.
import nodemailer from 'nodemailer';
import { localToday } from '../../web/public/js/meds.js';
import { digest } from '../src/alerts.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { loadMedication } from '../src/routes/medication.js';

const args = process.argv.slice(2);
const [rawName, to] = args.filter((a) => !a.startsWith('--'));
const name = rawName?.trim().toLowerCase();
const dryRun = args.includes('--dry-run');
if (!name || !to?.includes('@')) {
  console.error('Usage: npm run alerts -- <user> <email> [--en] [--dry-run]');
  process.exit(2);
}
const config = loadConfig();
const smtp = process.env.GOTA_SMTP_URL;
if (!dryRun && !smtp) {
  console.error('GOTA_SMTP_URL is not set. See docs/alerts.md, or try --dry-run.');
  process.exit(2);
}

const pool = createPool(config.databaseUrl);
try {
  const { rows: [user] } = await pool.query('select id, warn_days as "warnDays" from app_user where username = $1', [name]);
  if (!user) throw new Error('No such user.');
  const { rows: people } = await pool.query('select id from person where user_id = $1', [user.id]);
  const loaded = [];
  for (const person of people) loaded.push(await loadMedication(pool, config.fileKey, user, person));
  const mail = digest(loaded, localToday(), user.warnDays, args.includes('--en') ? 'en' : 'pt');
  if (!mail) console.log('Nothing is due.');
  else if (dryRun) console.log(`To: ${to}\nSubject: ${mail.subject}\n\n${mail.text}`);
  else {
    await nodemailer.createTransport(smtp).sendMail({ from: process.env.GOTA_ALERT_FROM ?? to, to, ...mail });
    console.log('Sent.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
