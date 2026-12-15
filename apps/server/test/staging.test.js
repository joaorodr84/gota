import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { backupToFile, restoreFromFile } from '../src/backup/backup.js';
import { dumpLines } from '../src/backup/dump.js';
import { loadConfig } from '../src/config.js';
import { claimInstance, environmentFrom } from '../src/environment.js';
import { migrate } from '../src/db.js';
import { seedStaging, STAGING_USERS } from '../src/staging-seed.js';
import { schemaPool, seed } from './seed.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const FILE_KEY = Buffer.alloc(32, 1);
const KEY = Buffer.alloc(32, 5);
let folder;
const made = [];
async function fresh(name) {
  const created = await schemaPool(url, name);
  made.push(created);
  return created.pool;
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'gota-staging-test-'));
});
after(async () => {
  for (const { pool, drop } of made) {
    await drop();
    await pool.end();
  }
  await rm(folder, { recursive: true, force: true });
});

test('the environment is one of three, and production when nothing is said', () => {
  assert.equal(environmentFrom({}), 'production');
  assert.equal(environmentFrom({ GOTA_ENVIRONMENT: 'staging' }), 'staging');
  assert.throws(() => environmentFrom({ GOTA_ENVIRONMENT: 'stagging' }), /one of development, staging, production/);
  assert.equal(loadConfig({ DATABASE_URL: 'x', GOTA_FILE_KEY: 'a'.repeat(64), GOTA_ENVIRONMENT: 'staging' }).environment, 'staging');
});

test('a database belongs to the first environment that claims it, and no other can start on it', { skip }, async () => {
  const pool = await fresh('gota_staging_claim');
  await claimInstance(pool, 'staging');
  await claimInstance(pool, 'staging');
  await assert.rejects(claimInstance(pool, 'production'), /belongs to staging, and this server is production/);
  const other = await fresh('gota_staging_claim2');
  await claimInstance(other, 'production');
  await assert.rejects(claimInstance(other, 'staging'), /belongs to production/);
});

test('seeding refuses outside staging, on an unmarked database, and on one that has users', { skip }, async () => {
  const pool = await fresh('gota_staging_refuse');
  await migrate(pool);
  const args = { pool, fileKey: FILE_KEY, password: 'an-invented-password' };
  await assert.rejects(seedStaging({ ...args, environment: 'production' }), /only runs in staging/);
  await assert.rejects(seedStaging({ ...args, environment: 'staging' }), /not marked as staging/);
  await claimInstance(pool, 'production');
  await assert.rejects(seedStaging({ ...args, environment: 'staging' }), /not marked as staging/);
  assert.equal((await pool.query('select count(*)::int as n from app_user')).rows[0].n, 0);
});

test('seeding fills an empty staging database through the real routes, once', { skip }, async () => {
  const pool = await fresh('gota_staging_seed');
  await migrate(pool);
  await claimInstance(pool, 'staging');
  const accounts = await seedStaging({ pool, fileKey: FILE_KEY, environment: 'staging', password: 'an-invented-password' });
  assert.deepEqual(Object.keys(accounts), STAGING_USERS);
  assert.equal(accounts['staging-ana'].codes.length, 10);
  const count = async (table) => (await pool.query(`select count(*)::int as n from ${table}`)).rows[0].n;
  assert.deepEqual([await count('app_user'), await count('person'), await count('report'), await count('report_file'), await count('medicine'), await count('prescription'), await count('session')], [2, 2, 4, 4, 1, 1, 0]);
  const results = await pool.query(`select count(*)::int as n from result`);
  assert.ok(results.rows[0].n >= 8);
  await assert.rejects(seedStaging({ pool, fileKey: FILE_KEY, environment: 'staging', password: 'an-invented-password' }), /already has users/);
});

test('a production backup cannot be restored into staging, nor the reverse, whatever the target holds', { skip }, async () => {
  const source = await fresh('gota_staging_source');
  await seed(source, FILE_KEY);
  const production = join(folder, 'production.gotabk');
  const staging = join(folder, 'staging.gotabk');
  await backupToFile(source, KEY, production, { environment: 'production' });
  await backupToFile(source, KEY, staging, { environment: 'staging' });

  const target = await fresh('gota_staging_target');
  await assert.rejects(restoreFromFile(target, KEY, production, { environment: 'staging' }), /comes from production and this is staging/);
  assert.equal((await target.query('select count(*)::int as n from app_user')).rows[0].n, 0);
  await assert.rejects(restoreFromFile(target, KEY, staging, { environment: 'production' }), /comes from staging and this is production/);
  assert.equal((await target.query('select count(*)::int as n from app_user')).rows[0].n, 0);
  // The same environment is fine, and the old backups with no environment in them count as production.
  assert.equal((await restoreFromFile(target, KEY, staging, { environment: 'staging' })).app_user, 1);
});

test('the backup header names the environment and the database marker is not carried in a backup', { skip }, async () => {
  const pool = await fresh('gota_staging_header');
  await seed(pool, FILE_KEY);
  await claimInstance(pool, 'staging');
  const lines = (await Array.fromAsync(dumpLines(pool, { environment: 'staging' }))).map((l) => JSON.parse(l));
  assert.equal(lines[0].environment, 'staging');
  assert.equal(lines[0].tables.includes('instance'), false);
});
