import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/crypto.js';
import { migrate } from '../src/db.js';
import { GUIDE, PDF, TOKEN, schemaPool, seed } from './seed.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const KEY = Buffer.alloc(32, 9);
const PASSWORD = 'a-long-password';
const RUI_TOKEN = 'invented-token-of-rui';
// Tables that belong to no user: sign-in failures by name or address, the job heartbeat, the
// claim on the environment and the list of applied migrations.
const SHARED = ['login_failure', 'job_run', 'instance', 'schema_migration'];
let db;
let server;
let origin;
let ana;
let rui;

const call = (method, path, { token = TOKEN, body } = {}) =>
  fetch(`${origin}/api${path}`, {
    method,
    headers: { 'x-gota': '1', cookie: `gota_session=${token}`, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });

const tables = async () =>
  (await db.pool.query(`select table_name from information_schema.tables where table_schema = current_schema() and table_type = 'BASE TABLE'`))
    .rows.map((r) => r.table_name).filter((name) => !SHARED.includes(name)).sort();
const counts = async () => {
  const out = {};
  for (const name of await tables()) out[name] = Number((await db.pool.query(`select count(*) from ${name}`)).rows[0].count);
  return out;
};

before(async () => {
  if (skip) return;
  db = await schemaPool(url, 'gota_account_test');
  await migrate(db.pool);
  ana = await seed(db.pool, KEY, { username: 'ana' });
  rui = await seed(db.pool, KEY, { username: 'rui', token: RUI_TOKEN });
  // The shared seed has no results or reference ranges; both users get one so no table is empty.
  for (const who of [ana, rui]) {
    await db.pool.query(
      `insert into result (report_id, position, test_id, specimen, value_number, printed_value)
       values ($1, 0, 'glucose', 'blood', 90, '90')`, [who.report]);
    await db.pool.query(
      `insert into reference_range (user_id, lab, test_id, low, high, unit, first_seen, last_seen)
       values ($1, 'LAB', 'glucose', 70, 100, 'mg/dL', '2026-01-02', '2026-01-02')`, [who.user]);
  }
  await db.pool.query('update app_user set password_hash = $1', [await hashPassword(PASSWORD)]);
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool: db.pool, fileKey: KEY, allowedHosts: [host], log() {}, access() {} }));
  origin = `http://${host}`;
});

after(async () => {
  server?.close();
  server?.closeAllConnections();
  await db?.drop();
  await db?.pool.end();
});

test('the export holds the account, every person, the PDFs and the medication', { skip }, async () => {
  const response = await call('GET', '/me/export');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /attachment/);
  const data = await response.json();
  assert.equal(data.format, 'gota-account-export-1');
  assert.equal(data.account.username, 'ana');
  assert.equal(data.people.length, 1);
  const [person] = data.people;
  assert.equal(person.person.name, 'Pessoa Exemplo');
  assert.equal(person.reports.length, 1);
  assert.deepEqual(Buffer.from(person.files[0].pdfBase64, 'base64'), PDF);
  assert.equal(person.medication.healthNumber, '123456789');
  assert.equal(person.medication.medicines[0].name, 'Medicamento Exemplo');
  assert.equal(person.medication.visits.length, 1);
  const text = JSON.stringify(data);
  // What would let a stranger collect medicine, and what protects the account, stays out.
  assert.ok(!text.includes(GUIDE.toString('base64')));
  assert.ok(!/password|totp|recovery/i.test(Object.keys(data.account).join()));
  assert.ok(data.notes.length >= 2);
});

test('the export holds nobody else\'s data', { skip }, async () => {
  const data = await (await call('GET', '/me/export', { token: RUI_TOKEN })).json();
  assert.equal(data.account.username, 'rui');
  assert.equal(data.people.length, 1);
  assert.notEqual(data.people[0].person.id, ana.person);
});

test('an unsigned request can neither export nor delete', { skip }, async () => {
  assert.equal((await call('GET', '/me/export', { token: 'nope' })).status, 401);
  assert.equal((await call('DELETE', '/me', { token: 'nope', body: { confirm: 'ana', password: PASSWORD } })).status, 401);
});

test('deleting needs the typed name and the password, and a failed try deletes nothing', { skip }, async () => {
  const before = await counts();
  assert.equal((await call('DELETE', '/me', { body: { confirm: 'ana', password: 'not-the-password-at-all' } })).status, 403);
  assert.equal((await call('DELETE', '/me', { body: { confirm: 'rui', password: PASSWORD } })).status, 400);
  assert.equal((await call('DELETE', '/me', { body: { password: PASSWORD } })).status, 400);
  assert.deepEqual(await counts(), before);
});

test('every table that holds user data is removed through the user row', { skip }, async () => {
  // A table added later that keeps health data but is not wired to app_user would survive a deletion.
  const { rows } = await db.pool.query(
    `select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent, c.confdeltype
     from pg_constraint c where c.contype = 'f' and c.connamespace = current_schema()::regnamespace`,
  );
  const cascaded = new Set(rows.filter((r) => r.confdeltype === 'c').map((r) => r.child));
  for (const name of await tables()) {
    if (name === 'app_user') continue;
    assert.ok(cascaded.has(name), `${name} has no cascading foreign key, so deleting a user would leave it behind`);
  }
});

test('deleting leaves nothing of the user and every row of the other user', { skip }, async () => {
  const mine = async (id) => {
    const person = (await db.pool.query('select id from person where user_id = $1', [id])).rows.map((r) => r.id);
    const one = async (sql, args) => Number((await db.pool.query(sql, args)).rows[0].count);
    return {
      app_user: await one('select count(*) from app_user where id = $1', [id]),
      session: await one('select count(*) from session where user_id = $1', [id]),
      recovery_code: await one('select count(*) from recovery_code where user_id = $1', [id]),
      reference_range: await one('select count(*) from reference_range where user_id = $1', [id]),
      person: person.length,
      report: await one('select count(*) from report where person_id = any($1)', [person]),
      report_file: await one('select count(*) from report_file where report_id in (select id from report where person_id = any($1))', [person]),
      result: await one('select count(*) from result where report_id in (select id from report where person_id = any($1))', [person]),
      person_private: await one('select count(*) from person_private where person_id = any($1)', [person]),
      medicine: await one('select count(*) from medicine where person_id = any($1)', [person]),
      prescription: await one('select count(*) from prescription where person_id = any($1)', [person]),
      visit: await one('select count(*) from visit where person_id = any($1)', [person]),
    };
  };
  const ruiBefore = await mine(rui.user);
  const anaBefore = await mine(ana.user);
  assert.ok(Object.values(anaBefore).every((n) => n >= 1), 'the seed must give ana a row in every table');
  const total = await counts();
  assert.deepEqual(Object.keys(total).sort(), Object.keys(anaBefore).sort(), 'a table is not covered by this test');

  const response = await call('DELETE', '/me', { body: { confirm: ' Ana ', password: PASSWORD } });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/);

  assert.ok(Object.values(await mine(ana.user)).every((n) => n === 0));
  assert.deepEqual(await mine(rui.user), ruiBefore);
  const after = await counts();
  for (const name of Object.keys(total)) assert.equal(after[name], total[name] - anaBefore[name], name);
  // The session went with the account, so the cookie is no use any more.
  assert.equal((await call('GET', '/me')).status, 401);
  assert.equal((await call('GET', '/me', { token: RUI_TOKEN })).status, 200);
});

test('asking for the password again is locked like sign-in, so a stolen session cannot guess it', { skip }, async () => {
  const token = 'invented-token-of-lia';
  const lia = await seed(db.pool, KEY, { username: 'lia', token });
  await db.pool.query('update app_user set password_hash = $1 where id = $2', [await hashPassword(PASSWORD), lia.user]);
  const wrong = () => call('DELETE', '/me', { token, body: { confirm: 'lia', password: 'a-wrong-password-again' } });
  const change = (current) => call('POST', '/password', { token, body: { current, next: 'a-new-long-password-1' } });
  for (let i = 0; i < 4; i += 1) assert.equal((await wrong()).status, 403);
  // The fifth wrong try is answered as wrong; from then on even the right password is refused,
  // on both routes that ask for it.
  assert.equal((await change('a-wrong-password-again')).status, 403);
  assert.equal((await wrong()).status, 429);
  assert.equal((await change(PASSWORD)).status, 429);
  assert.equal((await call('DELETE', '/me', { token, body: { confirm: 'lia', password: PASSWORD } })).status, 429);
  assert.equal(Number((await db.pool.query('select count(*) from app_user where id = $1', [lia.user])).rows[0].count), 1);
  // The same lock stops the sign-in form, which is the point of sharing it.
  const login = await fetch(`${origin}/api/login`, {
    method: 'POST', headers: { 'x-gota': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'lia', password: PASSWORD }),
  });
  assert.equal(login.status, 429);
});
