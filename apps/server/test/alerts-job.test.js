import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { JOB, parseTargets, runAlerts } from '../src/alerts-job.js';
import { loadConfig } from '../src/config.js';
import { sha256 } from '../src/crypto.js';
import { arm, jobStatus, LATE_AFTER_HOURS, recordRun } from '../src/job-runs.js';
import { schemaPool } from './seed.js';
import * as input from '../src/medication-input.js';
import { medicationStore } from '../src/medication-store.js';
import { migrate } from '../src/db.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const KEY = Buffer.alloc(32, 1);
const config = { fileKey: KEY };
let db;
let ids;

test('GOTA_ALERT_TO is read as user=address pairs, and anything else is an error', () => {
  assert.deepEqual(parseTargets(' Ana=ana@example.com, rui=rui@example.org '), [{ name: 'ana', to: 'ana@example.com' }, { name: 'rui', to: 'rui@example.org' }]);
  for (const bad of ['', 'ana', 'ana=', 'ana=nope', '=a@b.c', 'ana=a@b.c=d', 'ana=a@b.c,,x']) assert.throws(() => parseTargets(bad), /GOTA_ALERT_TO/, bad);
});

before(async () => {
  if (skip) return;
  db = await schemaPool(url, 'gota_alerts_job_test');
  await migrate(db.pool);
  // Ana has a prescription that has run out, so the mail is due; Rui has nothing.
  const ana = (await db.pool.query(`insert into app_user (username, password_hash) values ('ana', 'x') returning id`)).rows[0];
  await db.pool.query(`insert into app_user (username, password_hash) values ('rui', 'x')`);
  const person = (await db.pool.query(`insert into person (user_id, name) values ($1, 'CANARY-Pessoa-Exemplo') returning id`, [ana.id])).rows[0];
  const store = medicationStore(KEY, ana, person);
  // The same checks as a typed one: a medicine in use, and a prescription line for it that expires soon.
  const medicine = await store.insert(db.pool, 'medicine', input.medicine({
    name: 'CANARY-Exemplamina', strength: '20 mg', unitsPerPackage: 28, unitsAtHome: 10, schedule: { kind: 'daily', breakfast: 1 },
  }));
  let n = 0;
  await store.insert(db.pool, 'prescription', input.prescription({
    issuedOn: '2029-12-01',
    items: [{ description: 'CANARY-Exemplamina 20 mg', medicineId: medicine, packages: 2, collectedBefore: 0, validUntil: '2030-01-20' }],
  }, () => `i${n += 1}`));
  ids = { ana: ana.id };
});
after(async () => {
  await db?.drop();
  await db?.pool.end();
});

test('a run mails who has something due, names no one in what it prints, and leaves a heartbeat', { skip }, async () => {
  const sent = [];
  const counts = await runAlerts({
    pool: db.pool, config, today: '2030-01-10',
    targets: parseTargets('ana=ana@example.com,rui=rui@example.com'),
    send: async (to, mail) => sent.push({ to, mail }),
  });
  assert.deepEqual(counts, { sent: 1, nothing: 1, failed: 0 });
  assert.equal(sent[0].to, 'ana@example.com');
  assert.equal(`${sent[0].mail.subject}\n${sent[0].mail.text}`.includes('CANARY'), false);
  const status = await jobStatus(db.pool, JOB);
  assert.equal(status.late, false);
  assert.equal(status.error, null);
});

test('a failing mail server is counted, recorded as an error code only, and does not stop the others', { skip }, async () => {
  const counts = await runAlerts({
    pool: db.pool, config, today: '2030-01-10',
    targets: parseTargets('ana=ana@example.com,ghost=ghost@example.com,rui=rui@example.com'),
    send: async () => { throw Object.assign(new Error('connect ECONNREFUSED mail.example'), { code: 'ECONNREFUSED' }); },
  });
  assert.deepEqual(counts, { sent: 0, nothing: 1, failed: 2 });
  const { rows } = await db.pool.query('select last_error from job_run where job = $1', [JOB]);
  assert.equal(rows[0].last_error, 'ECONNREFUSED');
});

test('a dry run records nothing, and an old success makes the job late', { skip }, async () => {
  await db.pool.query('delete from job_run');
  await runAlerts({ pool: db.pool, config, today: '2030-01-10', dryRun: true, targets: parseTargets('ana=a@b.c'), send: async () => {} });
  assert.equal((await db.pool.query('select count(*)::int as n from job_run')).rows[0].n, 0);
  assert.deepEqual(await jobStatus(db.pool, JOB), { hours: null, late: false, error: null });

  await recordRun(db.pool, JOB);
  assert.equal((await jobStatus(db.pool, JOB)).late, false);
  await db.pool.query(`update job_run set last_ok = now() - interval '${LATE_AFTER_HOURS + 1} hours'`);
  const late = await jobStatus(db.pool, JOB);
  assert.equal(late.late, true);
  assert.ok(late.hours >= LATE_AFTER_HOURS);
  await db.pool.query(`update job_run set last_ok = now() - interval '${LATE_AFTER_HOURS - 2} hours'`);
  assert.equal((await jobStatus(db.pool, JOB)).late, false);
});

test('arming at start makes a schedule that never runs become late, without overwriting a real success', { skip }, async () => {
  await db.pool.query('delete from job_run');
  await arm(db.pool, JOB);
  assert.equal((await jobStatus(db.pool, JOB)).late, false);
  await db.pool.query(`update job_run set last_ok = now() - interval '2 days'`);
  assert.equal((await jobStatus(db.pool, JOB)).late, true);
  await arm(db.pool, JOB);
  assert.equal((await jobStatus(db.pool, JOB)).late, true, 'arming again must not hide a missed run');
  // A failure that never succeeded: no success on record at all is late, with the code shown.
  await db.pool.query('delete from job_run');
  await recordRun(db.pool, JOB, 'EAUTH');
  assert.deepEqual(await jobStatus(db.pool, JOB), { hours: null, late: true, error: 'EAUTH' });
});

test('the page is told, only when alerts are expected, that the mail is late', { skip }, async () => {
  const TOKEN = 'invented-token';
  await db.pool.query('delete from job_run');
  await db.pool.query(`insert into session values ($1, $2, now() + interval '1 hour')`, [sha256(TOKEN), ids.ana]);
  const me = async (alertsExpected) => {
    const server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const host = `127.0.0.1:${server.address().port}`;
    server.on('request', await createApp({ pool: db.pool, fileKey: KEY, allowedHosts: [host], alertsExpected, log() {}, access() {} }));
    try {
      return await (await fetch(`http://${host}/api/me`, { headers: { cookie: `gota_session=${TOKEN}` } })).json();
    } finally {
      server.close();
      server.closeAllConnections();
    }
  };
  assert.equal('alertsLate' in (await me(false)), false);
  await arm(db.pool, JOB);
  assert.equal((await me(true)).alertsLate, false);
  await db.pool.query(`update job_run set last_ok = now() - interval '3 days'`);
  assert.equal((await me(true)).alertsLate, true);
  assert.equal('alertsLate' in (await me(false)), false);
});

test('the config reads GOTA_ALERT_TO', () => {
  assert.equal(loadConfig({ DATABASE_URL: 'x', GOTA_FILE_KEY: 'a'.repeat(64), GOTA_ALERT_TO: 'ana=a@b.c' }).alertTo, 'ana=a@b.c');
  assert.equal(loadConfig({ DATABASE_URL: 'x', GOTA_FILE_KEY: 'a'.repeat(64) }).alertTo, '');
});
