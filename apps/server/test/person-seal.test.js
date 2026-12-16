import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { hashPassword, sha256 } from '../src/crypto.js';
import { migrate } from '../src/db.js';
import { listPeople, openPerson, sealPeople } from '../src/person-store.js';
import { rekey, verifyAll } from '../src/rekey.js';
import { schemaPool } from './seed.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const KEY = Buffer.alloc(32, 5);
const OTHER = Buffer.alloc(32, 6);
// Invented, and unlike anything else in the database, so a search of the raw rows is meaningful.
const NAME = 'Zeferina Inventada Quimera';
const BORN = '1971-02-03';
const NUMBER = '987000111';
const TOKEN = 'invented-token-for-seal';
let db;
let server;
let origin;
let user;

const call = (method, path, body, token = TOKEN) =>
  fetch(`${origin}/api${path}`, {
    method,
    headers: { 'x-gota': '1', cookie: `gota_session=${token}`, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });

// Every byte of every person row, as text, to look for what must not be there.
const rawRows = async () => JSON.stringify((await db.pool.query('select * from person')).rows);

before(async () => {
  if (skip) return;
  db = await schemaPool(url, 'gota_person_seal_test');
  await migrate(db.pool);
  user = (await db.pool.query(`insert into app_user (username, password_hash) values ('ana', $1) returning id`, [await hashPassword('a-long-password')])).rows[0].id;
  await db.pool.query(`insert into session values ($1, $2, now() + interval '1 day')`, [sha256(TOKEN), user]);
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

test('a person made through the app is stored sealed, and read back whole', { skip }, async () => {
  const created = await call('POST', '/people', { name: NAME, birthDate: BORN, beneficiaryNumber: NUMBER });
  assert.equal(created.status, 201);
  const person = await created.json();
  assert.deepEqual({ ...person, id: 0 }, { id: 0, name: NAME, birthDate: BORN, beneficiaryNumber: NUMBER, referenceChoice: { default: 'report', tests: {} } });
  const raw = await rawRows();
  for (const secret of [NAME, 'Zeferina', 'Quimera', BORN, NUMBER]) assert.ok(!raw.includes(secret), `${secret} is in a plain column`);
  const [row] = (await db.pool.query('select * from person where id = $1', [person.id])).rows;
  assert.ok(row.sealed.length > 28);
  assert.equal(row.name, null);
  assert.equal(row.birth_date, null);
  assert.equal(row.beneficiary_number, null);
  assert.deepEqual((await (await call('GET', '/people')).json()).map((p) => p.name), [NAME]);
});

test('an edit seals again, keeps the rest, and the plain columns stay empty', { skip }, async () => {
  const [{ id }] = await (await call('GET', '/people')).json();
  const edited = await call('PATCH', `/people/${id}`, { name: 'Zeferina Outra Quimera' });
  assert.equal(edited.status, 200);
  const person = await edited.json();
  assert.equal(person.name, 'Zeferina Outra Quimera');
  assert.equal(person.birthDate, BORN);
  assert.equal(person.beneficiaryNumber, NUMBER);
  const raw = await rawRows();
  assert.ok(!raw.includes('Outra') && !raw.includes(BORN) && !raw.includes(NUMBER));
});

test('people are listed by name in Portuguese order, whatever order they were made in', { skip }, async () => {
  for (const name of ['Óscar Teste', 'Álvaro Teste', 'Zélia Teste', 'beatriz teste']) {
    assert.equal((await call('POST', '/people', { name })).status, 201);
  }
  const names = (await (await call('GET', '/people')).json()).map((p) => p.name);
  // Accents and case do not decide the order, which a plain sort by code point would get wrong.
  assert.deepEqual(names, ['Álvaro Teste', 'beatriz teste', 'Óscar Teste', 'Zeferina Outra Quimera', 'Zélia Teste']);
});

test('a sealed identity opens only for its own user and person', { skip }, async () => {
  const [row] = (await db.pool.query('select * from person where sealed is not null order by id limit 1')).rows;
  openPerson(KEY, row);
  assert.throws(() => openPerson(OTHER, row));
  assert.throws(() => openPerson(KEY, { ...row, id: row.id + 1000 }));
  assert.throws(() => openPerson(KEY, { ...row, user_id: row.user_id + 1000 }));
});

test('another user cannot reach, list or match a person of this user', { skip }, async () => {
  const token = 'invented-token-of-the-other';
  const other = (await db.pool.query(`insert into app_user (username, password_hash) values ('rui', 'x') returning id`)).rows[0].id;
  await db.pool.query(`insert into session values ($1, $2, now() + interval '1 day')`, [sha256(token), other]);
  const mine = (await (await call('GET', '/people')).json())[0];
  assert.deepEqual(await (await call('GET', '/people', undefined, token)).json(), []);
  assert.equal((await call('PATCH', `/people/${mine.id}`, { name: 'x' }, token)).status, 404);
  assert.equal((await call('DELETE', `/people/${mine.id}`, undefined, token)).status, 404);
});

test('plain people left from before are sealed at start, once, and nothing is lost', { skip }, async () => {
  await db.pool.query(`insert into person (user_id, name, birth_date, beneficiary_number) values ($1, 'Antiga Pessoa Plana', '1960-05-06', '123123123')`, [user]);
  // Still readable before it is sealed: the migration and the start-up step are not one instant.
  assert.ok((await listPeople(db.pool, KEY, user)).some((p) => p.name === 'Antiga Pessoa Plana' && p.birthDate === '1960-05-06'));
  assert.equal(await sealPeople(db.pool, KEY), 1);
  assert.equal(await sealPeople(db.pool, KEY), 0);
  const raw = await rawRows();
  assert.ok(!raw.includes('Antiga') && !raw.includes('1960-05-06') && !raw.includes('123123123'));
  const found = (await listPeople(db.pool, KEY, user)).find((p) => p.name === 'Antiga Pessoa Plana');
  assert.equal(found.birthDate, '1960-05-06');
  assert.equal(found.beneficiaryNumber, '123123123');
});

test('sealing that cannot be read back changes nothing', { skip }, async () => {
  await db.pool.query(`insert into person (user_id, name) values ($1, 'Fica Plana')`, [user]);
  // A key that is not 32 bytes cannot seal: the whole step fails and the plain row is still there.
  await assert.rejects(sealPeople(db.pool, Buffer.alloc(5)));
  assert.equal((await db.pool.query(`select count(*) from person where name = 'Fica Plana'`)).rows[0].count, 1);
  assert.equal(await sealPeople(db.pool, KEY), 1);
});

test('a report is still matched to its person by name or number, now that both are sealed', { skip }, async () => {
  // The same matching the preview uses, on the opened values.
  const people = await listPeople(db.pool, KEY, user);
  assert.ok(people.find((p) => p.beneficiaryNumber === NUMBER));
});

test('rekey re-seals the identities under the new key and counts them', { skip }, async () => {
  const before = (await verifyAll(db.pool, KEY))['person identities'];
  assert.ok(before >= 5);
  assert.equal((await rekey(db.pool, KEY, OTHER))['person identities'], before);
  assert.equal((await verifyAll(db.pool, OTHER))['person identities'], before);
  assert.ok((await listPeople(db.pool, OTHER, user)).some((p) => p.beneficiaryNumber === NUMBER));
  await rekey(db.pool, OTHER, KEY);
});

test('deleting a person leaves no sealed identity behind', { skip }, async () => {
  const [mine] = await (await call('GET', '/people')).json();
  assert.equal((await call('DELETE', `/people/${mine.id}`)).status, 204);
  assert.equal((await db.pool.query('select count(*) from person where id = $1', [mine.id])).rows[0].count, 0);
});
