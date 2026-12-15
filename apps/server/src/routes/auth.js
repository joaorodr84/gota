import { hashPassword, newToken, sha256, verifyPassword } from '../crypto.js';
import { HttpError, readJson, send } from '../http.js';
import { JOB } from '../alerts-job.js';
import { jobStatus } from '../job-runs.js';
import { context, open } from '../sealed.js';
import { matchingStep, normaliseRecoveryCode } from '../totp.js';
import { ownPerson } from './people.js';

const SESSION_DAYS = 7;
// One name is locked after 5 wrong passwords. One address gets 20, more than a household sharing a
// connection will make by mistake and fewer than a script guessing across many names would need.
const MAX_FAILURES = 5;
const MAX_ADDRESS_FAILURES = 20;
const LOCK_MINUTES = 15;
// 14, up from 10, because the app is on the internet. Accounts made earlier keep working until their
// password is changed. Length matters more than mixing character kinds, so no other rule is added.
export const MIN_PASSWORD = 14;
// The same names as the check in migrations/002_theme.sql and the styles in the web app.
const THEMES = ['gota', 'dark', 'light'];

const cookie = (token, maxAge, secure) =>
  `gota_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

const tokenOf = (request) => /(?:^|;\s*)gota_session=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1];

export async function currentUser(pool, request) {
  const token = tokenOf(request);
  if (!token) return null;
  const { rows } = await pool.query(
    `select u.id, u.username, u.theme, u.default_person_id as "defaultPersonId",
       u.warn_days as "warnDays", u.max_months as "maxMonths" from session s join app_user u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export function authRoutes({ pool, fileKey, environment = 'production', alertsExpected = false, secureCookies, requireTotp = false, clientAddress = (request) => request.socket.remoteAddress ?? 'unknown' }) {
  // Checked for unknown users too, so the answer takes as long either way.
  const decoy = hashPassword(newToken());

  // The lock lives in Postgres: kept in memory, a restart would clear it, and on a host anyone can
  // make the server restart by crashing it. The name is cut short so a stranger cannot fill the
  // table with long made-up names; rows past their lock are removed as failures come in.
  async function lockedFor(userKey, addressKey) {
    const { rows } = await pool.query(
      'select key, failures from login_failure where key = any($1) and lock_until > now()',
      [[userKey, addressKey]],
    );
    return rows.some((row) => row.failures >= (row.key === userKey ? MAX_FAILURES : MAX_ADDRESS_FAILURES));
  }

  async function recordFailure(keys) {
    await pool.query('delete from login_failure where lock_until <= now()');
    for (const key of keys) {
      await pool.query(
        `insert into login_failure (key, failures, lock_until) values ($1, 1, now() + make_interval(mins => $2))
         on conflict (key) do update set
           failures = case when login_failure.lock_until > now() then login_failure.failures + 1 else 1 end,
           lock_until = now() + make_interval(mins => $2)`,
        [key, LOCK_MINUTES],
      );
    }
  }

  /**
   * The second factor: 'ok', 'setup' (required but not set up), 'missing' or 'wrong'. Both a
   * 6-digit code and a recovery code are taken from the same field.
   */
  async function secondFactor(row, code) {
    if (!row.totp_secret) return requireTotp ? 'setup' : 'ok';
    if (typeof code !== 'string' || !code.trim()) return 'missing';
    const secret = open(fileKey, row.totp_secret, context(row.id, 0, 'totp'));
    const step = matchingStep(secret, code.replace(/\s/g, ''));
    if (step !== null) {
      // Only a step later than the last one accepted: a code that was seen cannot be used again.
      const { rowCount } = await pool.query(
        'update app_user set totp_last_step = $1 where id = $2 and totp_last_step < $1',
        [step, row.id],
      );
      return rowCount ? 'ok' : 'wrong';
    }
    const { rowCount } = await pool.query('delete from recovery_code where user_id = $1 and code_hash = $2', [
      row.id,
      sha256(normaliseRecoveryCode(code)),
    ]);
    return rowCount ? 'ok' : 'wrong';
  }

  async function login({ request, response }) {
    const { username, password, code } = await readJson(request);
    if (typeof username !== 'string' || typeof password !== 'string') throw new HttpError(400, 'bad_request');
    const name = username.trim().toLowerCase();
    const userKey = `user:${name.slice(0, 100)}`;
    const addressKey = `ip:${clientAddress(request)}`;
    if (await lockedFor(userKey, addressKey)) throw new HttpError(429, 'too_many_attempts');

    const { rows } = await pool.query('select id, password_hash, totp_secret from app_user where username = $1', [name]);
    const ok = await verifyPassword(password, rows[0]?.password_hash ?? (await decoy));
    if (!rows[0] || !ok) {
      await recordFailure([userKey, addressKey]);
      throw new HttpError(401, 'wrong_login');
    }
    // Asked only once the password is right, so the answer never says whether a name exists.
    const second = await secondFactor(rows[0], code);
    if (second === 'setup') throw new HttpError(403, 'totp_not_set_up');
    if (second === 'missing') throw new HttpError(401, 'code_needed');
    if (second === 'wrong') {
      await recordFailure([userKey, addressKey]);
      throw new HttpError(401, 'wrong_code');
    }
    // Only the name is cleared: a success must not wipe what the address has earned.
    await pool.query('delete from login_failure where key = $1', [userKey]);
    const token = newToken();
    await pool.query('delete from session where expires_at <= now()');
    await pool.query(`insert into session values ($1, $2, now() + make_interval(days => $3))`, [
      sha256(token),
      rows[0].id,
      SESSION_DAYS,
    ]);
    send(response, 200, { username: name }, { 'set-cookie': cookie(token, SESSION_DAYS * 86400, secureCookies) });
  }

  async function logout({ request, response }) {
    const token = tokenOf(request);
    if (token) await pool.query('delete from session where token_hash = $1', [sha256(token)]);
    send(response, 204, undefined, { 'set-cookie': cookie('', 0, secureCookies) });
  }

  const account = ({ username, theme, defaultPersonId, warnDays, maxMonths }) =>
    ({ username, theme, defaultPersonId, warnDays, maxMonths, environment });

  async function me({ response, user }) {
    // Said to the person it concerns, in the app they look at, only when mail is expected at all.
    const alerts = alertsExpected ? await jobStatus(pool, JOB) : null;
    send(response, 200, { ...account(user), ...(alerts && { alertsLate: alerts.late }) });
  }

  // Each field is changed only when it is sent.
  async function updateMe({ request, response, user }) {
    const body = await readJson(request);
    const next = { ...user };
    if ('theme' in body) {
      if (!THEMES.includes(body.theme)) throw new HttpError(400, 'bad_request');
      next.theme = body.theme;
    }
    if ('defaultPersonId' in body) {
      if (body.defaultPersonId !== null && !Number.isSafeInteger(body.defaultPersonId)) {
        throw new HttpError(400, 'bad_request');
      }
      if (body.defaultPersonId !== null) await ownPerson(pool, user, body.defaultPersonId);
      next.defaultPersonId = body.defaultPersonId;
    }
    for (const [field, min, max] of [['warnDays', 0, 90], ['maxMonths', 1, 12]]) {
      if (!(field in body)) continue;
      if (!Number.isInteger(body[field]) || body[field] < min || body[field] > max) {
        throw new HttpError(400, 'bad_number');
      }
      next[field] = body[field];
    }
    await pool.query(
      'update app_user set theme = $1, default_person_id = $2, warn_days = $3, max_months = $4 where id = $5',
      [next.theme, next.defaultPersonId, next.warnDays, next.maxMonths, user.id],
    );
    send(response, 200, account(next));
  }

  async function changePassword({ request, response, user }) {
    const { current, next } = await readJson(request);
    if (typeof current !== 'string' || typeof next !== 'string') throw new HttpError(400, 'bad_request');
    if (next.length < MIN_PASSWORD) throw new HttpError(400, 'password_too_short');
    const { rows } = await pool.query('select password_hash from app_user where id = $1', [user.id]);
    if (!(await verifyPassword(current, rows[0].password_hash))) throw new HttpError(403, 'wrong_password');
    await pool.query('update app_user set password_hash = $1 where id = $2', [await hashPassword(next), user.id]);
    // Every other signed-in browser is signed out.
    await pool.query('delete from session where user_id = $1 and token_hash <> $2', [
      user.id,
      sha256(tokenOf(request)),
    ]);
    send(response, 204);
  }

  return [
    ['POST', '/api/login', login, { public: true }],
    ['POST', '/api/logout', logout, { public: true }],
    ['GET', '/api/me', me],
    ['PATCH', '/api/me', updateMe],
    ['POST', '/api/password', changePassword],
  ];
}
