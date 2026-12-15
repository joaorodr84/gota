// One run of the alert mail for every address in GOTA_ALERT_TO ("user=address,user=address").
// Kept apart from the command so it can be run with a pretend mail server in tests.
import { digest } from './alerts.js';
import { recordRun } from './job-runs.js';
import { loadMedication } from './routes/medication.js';
import { localToday } from '../../web/public/js/meds.js';

export const JOB = 'alerts';

/** "ana=ana@example.com, rui=rui@example.com" into [{ name, to }]. Throws on anything else. */
export function parseTargets(text) {
  const targets = (text ?? '').split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
    const [name, to, ...rest] = part.split('=');
    if (!name?.trim() || !/^[^@\s]+@[^@\s]+$/.test(to ?? '') || rest.length > 0) {
      throw new Error('GOTA_ALERT_TO must look like "user=address@example.com,user2=other@example.com".');
    }
    return { name: name.trim().toLowerCase(), to: to.trim() };
  });
  if (targets.length === 0) throw new Error('GOTA_ALERT_TO is empty.');
  return targets;
}

async function mailFor(pool, config, name, language, today) {
  const { rows: [user] } = await pool.query('select id, warn_days as "warnDays" from app_user where username = $1', [name]);
  if (!user) throw new Error('no such user');
  const { rows: people } = await pool.query('select id from person where user_id = $1', [user.id]);
  const loaded = [];
  for (const person of people) loaded.push(await loadMedication(pool, config.fileKey, user, person));
  return digest(loaded, today, user.warnDays, language);
}

/**
 * Runs every target. A failure for one does not stop the rest. Returns counts only, because the
 * output goes to a scheduler's log, which is not the place for an address or a name.
 * `send(to, mail)` is given so tests need no mail server; with `dryRun` it prints instead of mailing.
 */
export async function runAlerts({ pool, config, targets, language = 'pt', dryRun = false, send, today = localToday() }) {
  const counts = { sent: 0, nothing: 0, failed: 0 };
  let firstError = null;
  for (const { name, to } of targets) {
    try {
      const mail = await mailFor(pool, config, name, language, today);
      if (!mail) counts.nothing += 1;
      else {
        await send(to, mail);
        counts.sent += 1;
      }
    } catch (error) {
      counts.failed += 1;
      firstError ??= error.code ?? error.message;
    }
  }
  // A dry run proves nothing about the mail server, so it is not a heartbeat.
  if (!dryRun) await recordRun(pool, JOB, counts.failed > 0 ? firstError : null);
  return counts;
}
