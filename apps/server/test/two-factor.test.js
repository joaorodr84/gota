import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/crypto.js';
import { createPool, migrate } from '../src/db.js';
import { MIN_PASSWORD } from '../src/routes/auth.js';
import { base32, codeAt, fromBase32, matchingStep, newRecoveryCode, stepAt } from '../src/totp.js';
import { enrolTotp } from '../src/totp-store.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const SCHEMA = 'gota_two_factor_test';
const KEY = Buffer.alloc(32, 7);
const PASSWORD = 'a-long-password';
const servers = [];
let pool;

async function serve(options = {}) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey: KEY, allowedHosts: [host], log() {}, ...options }));
  servers.push(server);
  return `http://${host}`;
}

const login = async (origin, body) => {
  const response = await fetch(`${origin}/api/login`, {
    method: 'POST',
    headers: { 'x-gota': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'ana', password: PASSWORD, ...body }),
  });
  return { status: response.status, json: await response.json().catch(() => null) };
};

before(async () => {
  if (skip) return;
  // Its own schema, never "public": see login-lock.test.js.
  const admin = createPool(url);
  await admin.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA}`);
  await admin.end();
  const inSchema = new URL(url);
  inSchema.searchParams.set('options', `-c search_path=${SCHEMA}`);
  pool = createPool(inSchema.toString());
  await migrate(pool);
  const hash = await hashPassword(PASSWORD);
  for (const name of ['ana', 'rui']) await pool.query('insert into app_user (username, password_hash) values ($1, $2)', [name, hash]);
});

after(async () => {
  servers.forEach((server) => (server.close(), server.closeAllConnections()));
  await pool?.query(`drop schema if exists ${SCHEMA} cascade`);
  await pool?.end();
});

// RFC 6238, appendix B: the secret "12345678901234567890" and its published codes (last 6 digits).
test('the one-time code matches the RFC 6238 test vectors', () => {
  const secret = Buffer.from('12345678901234567890');
  for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037']]) {
    assert.equal(codeAt(secret, stepAt(seconds * 1000)), code, `at ${seconds}`);
  }
});

test('a code is accepted one step either side and no further, and base32 round-trips', () => {
  const secret = Buffer.from('12345678901234567890');
  const now = 1_111_111_109_000;
  const step = stepAt(now);
  assert.equal(matchingStep(secret, codeAt(secret, step - 1), now), step - 1);
  assert.equal(matchingStep(secret, codeAt(secret, step + 1), now), step + 1);
  assert.equal(matchingStep(secret, codeAt(secret, step + 2), now), null);
  assert.equal(matchingStep(secret, '12345', now), null);
  assert.equal(base32(secret), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(fromBase32('gezd gnbv-GY3TQOJQGEZDGNBVGY3TQOJQ'), secret);
  assert.match(newRecoveryCode(), /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
});

test('the shortest password is 14 characters', () => {
  assert.equal(MIN_PASSWORD, 14);
});

test('nobody can register: no route makes a user, and only the command line does', async () => {
  const seen = [];
  const pool = { query: async (sql) => (seen.push(sql), { rows: [], rowCount: 0 }) };
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey: KEY, allowedHosts: [host], log() {} }));
  servers.push(server);
  for (const path of ['/api/register', '/api/signup', '/api/users', '/api/user', '/api/account', '/api/me', '/api/login/new']) {
    const response = await fetch(`http://${host}${path}`, {
      method: 'POST',
      headers: { 'x-gota': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'stranger', password: 'a-stranger-password' }),
    });
    assert.ok([401, 404].includes(response.status), `${path} gave ${response.status}`);
  }
  assert.equal(seen.some((sql) => /insert into app_user/i.test(sql)), false);

  // And nothing in the server's own code can: the one insert is in the command line tool.
  const inserting = [];
  for (const entry of await readdir(new URL('../src/', import.meta.url), { recursive: true })) {
    if (entry.endsWith('.js') && /insert into app_user/i.test(await readFile(new URL(`../src/${entry}`, import.meta.url), 'utf8'))) {
      inserting.push(entry);
    }
  }
  // The staging seed makes two invented accounts, from the command line only: nothing the server
  // loads may import it.
  assert.deepEqual(inserting, ['staging-seed.js']);
  for (const entry of await readdir(new URL('../src/', import.meta.url), { recursive: true })) {
    if (entry.endsWith('.js') && entry !== 'staging-seed.js') {
      assert.doesNotMatch(await readFile(new URL(`../src/${entry}`, import.meta.url), 'utf8'), /staging-seed/, `${entry} must not load the seed`);
    }
  }
  assert.match(await readFile(new URL('../bin/user.js', import.meta.url), 'utf8'), /insert into app_user/);
});

test('without the requirement, a user with no second factor signs in', { skip }, async () => {
  const origin = await serve();
  assert.equal((await login(origin, {})).status, 200);
});

test('with the requirement, a user with no second factor cannot sign in, and a wrong password says nothing of it', { skip }, async () => {
  const origin = await serve({ requireTotp: true });
  const refused = await login(origin, {});
  assert.equal(refused.status, 403);
  assert.equal(refused.json.error, 'totp_not_set_up');
  assert.equal((await login(origin, { password: 'not-the-password-at-all' })).json.error, 'wrong_login');
});

test('once set up, the code is asked for, checked, and works once', { skip }, async () => {
  const origin = await serve({ requireTotp: true });
  const { secret, codes, uri } = await enrolTotp(pool, KEY, 'ana');
  assert.equal(codes.length, 10);
  assert.match(uri, /^otpauth:\/\/totp\/Gota:ana\?secret=[A-Z2-7]+&issuer=Gota/);
  // The secret is sealed and the codes hashed: nothing readable is in the table.
  const row = (await pool.query('select totp_secret from app_user where username = $1', ['ana'])).rows[0];
  assert.equal(row.totp_secret.includes(fromBase32(secret)), false);
  assert.equal((await pool.query('select count(*)::int as n from recovery_code')).rows[0].n, 10);

  assert.equal((await login(origin, {})).json.error, 'code_needed');
  assert.equal((await login(origin, { code: '000000' })).json.error, 'wrong_code');
  const now = Date.now();
  const bytes = fromBase32(secret);
  const good = codeAt(bytes, stepAt(now));
  assert.equal((await login(origin, { code: good })).status, 200);
  // The same code a second later is a replay.
  assert.equal((await login(origin, { code: good })).json.error, 'wrong_code');
});

test('a recovery code works once and then is gone', { skip }, async () => {
  const origin = await serve({ requireTotp: true });
  const { codes } = await enrolTotp(pool, KEY, 'ana');
  assert.equal((await login(origin, { code: codes[0].toLowerCase().replaceAll('-', ' ') })).status, 200);
  assert.equal((await login(origin, { code: codes[0] })).json.error, 'wrong_code');
  assert.equal((await login(origin, { code: codes[1] })).status, 200);
});

test('wrong codes count toward the lock, so a code cannot be guessed', { skip }, async () => {
  await pool.query('delete from login_failure');
  const origin = await serve({ requireTotp: true });
  await enrolTotp(pool, KEY, 'ana');
  for (let i = 0; i < 5; i += 1) assert.equal((await login(origin, { code: '000000' })).status, 401);
  assert.equal((await login(origin, { code: '000000' })).status, 429);
});

test('starting over invalidates the old secret, the old codes and the sessions', { skip }, async () => {
  await pool.query('delete from login_failure');
  const first = await enrolTotp(pool, KEY, 'rui');
  await pool.query(`insert into session select '\\x01'::bytea, id, now() + interval '1 day' from app_user where username = 'rui'`);
  const second = await enrolTotp(pool, KEY, 'rui');
  assert.notEqual(first.secret, second.secret);
  assert.equal((await pool.query(`select count(*)::int as n from session s join app_user u on u.id = s.user_id where u.username = 'rui'`)).rows[0].n, 0);
  const origin = await serve({ requireTotp: true });
  const rui = (body) => login(origin, { username: 'rui', ...body });
  assert.equal((await rui({ code: first.codes[0] })).json.error, 'wrong_code');
  assert.equal((await rui({ code: second.codes[0] })).status, 200);
  assert.equal(await enrolTotp(pool, KEY, 'nobody'), null);
});
