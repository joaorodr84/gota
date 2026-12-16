import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { encrypt, sha256 } from '../src/crypto.js';
import { createPool, migrate } from '../src/db.js';
import { medicationStore } from '../src/medication-store.js';
import { sealPeople } from '../src/person-store.js';
import { rekey, verifyAll } from '../src/rekey.js';
import { context, sealJson } from '../src/sealed.js';
import { enrolTotp } from '../src/totp-store.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const SCHEMA = 'gota_rekey_test';
const OLD = Buffer.alloc(32, 1);
const NEW = Buffer.alloc(32, 2);
const PDF = Buffer.from('%PDF-1.4 invented report');
const GUIDE = Buffer.from('%PDF-1.4 invented guide');
const TOKEN = 'invented-session-token';
let pool;
let ids;
let server;

async function seed() {
  await pool.query('delete from app_user');
  const user = (await pool.query(`insert into app_user (username, password_hash) values ('ana', 'x') returning id`)).rows[0];
  const person = (await pool.query(`insert into person (user_id, name) values ($1, 'Pessoa Exemplo') returning id`, [user.id])).rows[0];
  const hash = 'a'.repeat(64);
  const report = (await pool.query(
    `insert into report (person_id, lab, collected_on, notes, warnings, file_name, file_sha256, parser_version)
     values ($1, 'LAB', '2026-01-02', '[]', '[]', 'r.pdf', $2, '0') returning id`, [person.id, hash])).rows[0];
  const sealed = encrypt(OLD, PDF, `${user.id}:${hash}`);
  await pool.query('insert into report_file values ($1, $2, $3, $4)', [report.id, sealed.iv, sealed.tag, sealed.content]);
  await pool.query('insert into person_private values ($1, $2)', [person.id, sealJson(OLD, { healthNumber: '123456789' }, context(user.id, person.id, 'person'))]);
  const store = medicationStore(OLD, user, person);
  await store.insert(pool, 'medicine', { name: 'Medicamento Exemplo' });
  const prescription = await store.insert(pool, 'prescription', { items: [] });
  await store.insert(pool, 'visit', { date: '2026-01-03' });
  await store.setFile(pool, prescription, GUIDE);
  await sealPeople(pool, OLD);
  await enrolTotp(pool, OLD, 'ana');
  await pool.query('insert into session values ($1, $2, now() + interval \'1 day\')', [sha256(TOKEN), user.id]);
  return { user: user.id, person: person.id, report: report.id, prescription };
}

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
  ids = await seed();
});

after(async () => {
  server?.close();
  server?.closeAllConnections();
  await pool?.query(`drop schema if exists ${SCHEMA} cascade`);
  await pool?.end();
});

test('every bytea column is either listed as sealed (and re-sealed) or known not to be', { skip }, async () => {
  const { rows } = await pool.query(
    `select table_name || '.' || column_name as name from information_schema.columns
      where table_schema = $1 and data_type = 'bytea' order by 1`, [SCHEMA]);
  assert.deepEqual(rows.map((r) => r.name), [
    'app_user.totp_secret', 'medicine.sealed', 'person.sealed', 'person_private.sealed', 'prescription.file', 'prescription.sealed',
    'recovery_code.code_hash', 'report_file.content', 'report_file.iv', 'report_file.tag', 'session.token_hash', 'visit.sealed',
  ]);
  // Not sealed: hashes of tokens and codes. Everything else is in rekey.js.
});

test('--check opens every sealed value and counts them', { skip }, async () => {
  assert.deepEqual(await verifyAll(pool, OLD), {
    'report files': 1, 'person identities': 1, 'health service numbers': 1, 'medicine records': 1, 'prescription records': 1,
    'visit records': 1, 'prescription guides': 1, 'second-factor secrets': 1,
  });
  await assert.rejects(verifyAll(pool, NEW));
});

test('a rekey that finds one bad row changes nothing at all', { skip }, async () => {
  // A medicine sealed under some other key, as a restore from a mixed-up backup could leave.
  await pool.query('insert into medicine (person_id, sealed) values ($1, $2)', [ids.person, sealJson(Buffer.alloc(32, 9), {}, context(ids.user, ids.person, 'medicine'))]);
  await assert.rejects(rekey(pool, OLD, NEW));
  await pool.query(`delete from medicine where id = (select max(id) from medicine)`);
  // The old key still opens everything: the good rows were not left half done.
  assert.equal((await verifyAll(pool, OLD))['report files'], 1);
  await assert.rejects(rekey(pool, OLD, OLD), /same as the old/);
});

test('after a rekey the new key opens everything, the old one nothing, and the app serves it', { skip }, async () => {
  const counts = await rekey(pool, OLD, NEW);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 8);
  await verifyAll(pool, NEW);
  await assert.rejects(verifyAll(pool, OLD));

  // The real server, started with the new key, reads what the old one wrote.
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey: NEW, allowedHosts: [host], log() {} }));
  const get = async (path) => {
    const response = await fetch(`http://${host}${path}`, { headers: { cookie: `gota_session=${TOKEN}` } });
    return { status: response.status, body: Buffer.from(await response.arrayBuffer()) };
  };
  assert.deepEqual((await get(`/api/reports/${ids.report}/file`)).body, PDF);
  assert.deepEqual((await get(`/api/prescriptions/${ids.prescription}/file`)).body, GUIDE);
  const medication = JSON.parse((await get(`/api/people/${ids.person}/medication`)).body);
  assert.equal(medication.medicines[0].name, 'Medicamento Exemplo');
  assert.equal(medication.healthNumber, '123456789');
});
