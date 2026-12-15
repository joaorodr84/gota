import { hashPassword, newToken, sha256, verifyPassword } from '../crypto.js';
import { HttpError, readJson, send } from '../http.js';
import { ownPerson } from './people.js';

const SESSION_DAYS = 7;
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
export const MIN_PASSWORD = 10;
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

export function authRoutes({ pool, secureCookies }) {
  // Kept in memory: a restart clears it, which only the person at the machine can do.
  const failures = new Map();
  // Checked for unknown users too, so the answer takes as long either way.
  const decoy = hashPassword(newToken());

  async function login({ request, response }) {
    const { username, password } = await readJson(request);
    if (typeof username !== 'string' || typeof password !== 'string') throw new HttpError(400, 'bad_request');
    const name = username.trim().toLowerCase();
    const entry = failures.get(name);
    if (entry?.count >= MAX_FAILURES && Date.now() < entry.until) throw new HttpError(429, 'too_many_attempts');

    const { rows } = await pool.query('select id, password_hash from app_user where username = $1', [name]);
    const ok = await verifyPassword(password, rows[0]?.password_hash ?? (await decoy));
    if (!rows[0] || !ok) {
      const count = entry && Date.now() < entry.until ? entry.count + 1 : 1;
      failures.set(name, { count, until: Date.now() + LOCK_MINUTES * 60_000 });
      throw new HttpError(401, 'wrong_login');
    }
    failures.delete(name);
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
    ({ username, theme, defaultPersonId, warnDays, maxMonths });

  async function me({ response, user }) {
    send(response, 200, account(user));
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
