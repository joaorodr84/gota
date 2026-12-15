import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { backupToFile, readBackup, restoreFromFile, verifyBackupFile } from '../src/backup/backup.js';
import { dumpLines } from '../src/backup/dump.js';
import { backupKeyFrom, decryptFrom, encryptTo } from '../src/backup/format.js';
import { GUIDE, PDF, schemaPool, seed, TOKEN } from './seed.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const FILE_KEY = Buffer.alloc(32, 1);
const KEY = Buffer.alloc(32, 5);

// --- the file format: no database needed ---

const collect = async (iterable) => Buffer.concat(await Array.fromAsync(iterable));
const seal = (key, data) => collect(encryptTo(key)(Readable.from([data])));
const open = (key, file) => collect(decryptFrom(key)(Readable.from([file])));

test('the backup format round-trips data of several frames and an empty file', async () => {
  const data = randomBytes(2_500_000);
  const file = await seal(KEY, data);
  assert.ok(file.length > data.length);
  assert.deepEqual(await open(KEY, file), data);
  assert.deepEqual(await open(KEY, await seal(KEY, Buffer.alloc(0))), Buffer.alloc(0));
  // Arriving a few bytes at a time changes nothing.
  const pieces = Array.from({ length: Math.ceil(file.length / 7919) }, (_, i) => file.subarray(i * 7919, (i + 1) * 7919));
  assert.deepEqual(await collect(decryptFrom(KEY)(Readable.from(pieces))), data);
});

test('the backup format refuses a wrong key, a changed byte, a cut end, a missing or repeated frame', async () => {
  const data = randomBytes(2_500_000);
  const file = await seal(KEY, data);
  await assert.rejects(open(Buffer.alloc(32, 6), file), /wrong key|changed/);
  const changed = Buffer.from(file);
  changed[file.length >> 1] ^= 1;
  await assert.rejects(open(KEY, changed), /wrong key|changed/);
  await assert.rejects(open(KEY, file.subarray(0, file.length - 100)), /cut short/);
  await assert.rejects(open(KEY, Buffer.from('not a backup at all')), /not a Gota backup/);
  // Frames: 8 bytes of magic, then [4 length][12 iv][1 MiB][16 tag] twice, then the short last one.
  const frame = 4 + 12 + 1024 * 1024 + 16;
  const [first, second] = [file.subarray(8, 8 + frame), file.subarray(8 + frame, 8 + 2 * frame)];
  const rest = file.subarray(8 + 2 * frame);
  const magic = file.subarray(0, 8);
  await assert.rejects(open(KEY, Buffer.concat([magic, first, rest])), /cut short|wrong key|changed/); // dropped
  await assert.rejects(open(KEY, Buffer.concat([magic, second, first, rest])), /wrong key|changed/); // swapped
  await assert.rejects(open(KEY, Buffer.concat([magic, first, first, second, rest])), /wrong key|changed/); // repeated
  await assert.rejects(open(KEY, Buffer.concat([file, first])), /after its end|wrong key|changed/); // appended
});

test('the backup key must be 64 hex characters and not the file key', () => {
  assert.throws(() => backupKeyFrom('abc', FILE_KEY), /64 hex/);
  assert.throws(() => backupKeyFrom(FILE_KEY.toString('hex'), FILE_KEY), /not be the same/);
  assert.deepEqual(backupKeyFrom(KEY.toString('hex'), FILE_KEY), KEY);
});

// --- the database: its own schemas, never "public" ---

let source;
let target;
let folder;
let file;
let ids;
let counts;

before(async () => {
  if (skip) return;
  source = await schemaPool(url, 'gota_backup_test_source');
  target = await schemaPool(url, 'gota_backup_test_target');
  folder = await mkdtemp(join(tmpdir(), 'gota-backup-test-'));
  file = join(folder, 'invented.gotabk');
  ids = await seed(source.pool, FILE_KEY);
});

after(async () => {
  await source?.drop();
  await target?.drop();
  await source?.pool.end();
  await target?.pool.end();
  if (folder) await rm(folder, { recursive: true, force: true });
});

test('a backup file holds nothing readable, though the dump inside it does', { skip }, async () => {
  await backupToFile(source.pool, KEY, file);
  const bytes = await readFile(file);
  for (const word of ['Pessoa Exemplo', 'Medicamento', 'LAB', 'ana', '2026-01-02', 'GOTABK1\n'.repeat(2)]) {
    assert.equal(bytes.includes(word), false, word);
  }
  // The same dump, in the clear, does have the name: the check above is not looking at nothing.
  const plain = (await Array.fromAsync(dumpLines(source.pool))).join('');
  assert.match(plain, /Pessoa Exemplo/);
  assert.equal(plain.includes('invented-session-token'), false);
  assert.equal(/"login_failure"|"session"/.test(plain), false);
});

test('a restore into an empty database brings back every row, with the cycle and the sequences', { skip }, async () => {
  counts = await restoreFromFile(target.pool, KEY, file);
  const of = async (pool, sql) => (await pool.query(sql)).rows;
  for (const table of ['app_user', 'person', 'report', 'report_file', 'person_private', 'medicine', 'prescription', 'visit']) {
    assert.equal(counts[table], 1, table);
    assert.deepEqual(
      await of(target.pool, `select * from ${table} order by 1`),
      await of(source.pool, `select * from ${table} order by 1`),
      `${table} is the same`,
    );
  }
  // Left out on purpose: whoever holds a stolen backup must not be signed in by it.
  assert.equal((await of(target.pool, 'select count(*)::int as n from session'))[0].n, 0);
  assert.equal((await of(target.pool, 'select count(*)::int as n from login_failure'))[0].n, 0);
  // The two tables that point at each other came back pointing at each other.
  assert.equal((await of(target.pool, 'select default_person_id from app_user'))[0].default_person_id, ids.person);
  // A new row continues the numbering instead of colliding with the restored one.
  const added = (await target.pool.query(`insert into person (user_id, name) values ($1, 'Outra') returning id`, [ids.user])).rows[0];
  assert.ok(added.id > ids.person);
});

test('the restored database works with the real server and the file key', { skip }, async () => {
  await target.pool.query(`insert into session values ($1, $2, now() + interval '1 day') on conflict do nothing`, [
    (await import('../src/crypto.js')).sha256(TOKEN), ids.user,
  ]);
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool: target.pool, fileKey: FILE_KEY, allowedHosts: [host], log() {} }));
  try {
    const get = async (path) => Buffer.from(await (await fetch(`http://${host}${path}`, { headers: { cookie: `gota_session=${TOKEN}` } })).arrayBuffer());
    assert.deepEqual(await get(`/api/reports/${ids.report}/file`), PDF);
    assert.deepEqual(await get(`/api/prescriptions/${ids.prescription}/file`), GUIDE);
    assert.equal(JSON.parse(await get(`/api/people/${ids.person}/medication`)).healthNumber, '123456789');
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test('a restore never merges into a database that has rows', { skip }, async () => {
  await assert.rejects(restoreFromFile(target.pool, KEY, file), /not be empty|not empty/);
  assert.equal((await target.pool.query('select count(*)::int as n from person')).rows[0].n, 2);
});

test('a wrong key, or a damaged file, restores nothing', { skip }, async () => {
  const fresh = await schemaPool(url, 'gota_backup_test_fresh');
  try {
    await assert.rejects(restoreFromFile(fresh.pool, Buffer.alloc(32, 9), file), /wrong key|changed/);
    const bytes = await readFile(file);
    const damaged = join(folder, 'damaged.gotabk');
    await writeFile(damaged, bytes.subarray(0, bytes.length - 40));
    await assert.rejects(restoreFromFile(fresh.pool, KEY, damaged), /cut short|incomplete|wrong key|changed/);
    const { rows } = await fresh.pool.query('select count(*)::int as n from app_user');
    assert.equal(rows[0].n, 0);
  } finally {
    await fresh.drop();
    await fresh.pool.end();
  }
});

test('verifying a backup restores it into a scratch schema, checks it, and leaves nothing behind', { skip }, async () => {
  const result = await verifyBackupFile(source.pool.options.connectionString.replace(/[?&]options=[^&]*/, ''), KEY, FILE_KEY, file);
  assert.equal(result.counts.report_file, 1);
  assert.equal(result.sealed['report files'], 1);
  const left = await source.pool.query(`select nspname from pg_namespace where nspname like 'gota_restore_check_%'`);
  assert.deepEqual(left.rows, []);
  // With a file key that does not open the sealed values, verification says so.
  await assert.rejects(verifyBackupFile(source.pool.options.connectionString.replace(/[?&]options=[^&]*/, ''), KEY, Buffer.alloc(32, 3), file));
  assert.deepEqual((await source.pool.query(`select nspname from pg_namespace where nspname like 'gota_restore_check_%'`)).rows, []);
});

test('readBackup yields the header first and the end marker last', { skip }, async () => {
  const entries = await Array.fromAsync(readBackup((await import('node:fs')).createReadStream(file), KEY));
  assert.equal(entries[0].t, 'header');
  assert.equal(entries.at(-1).t, 'end');
  assert.ok(entries[0].migrations.includes('007_two_factor.sql'));
});
