import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { clientAddressReader } from '../src/client-address.js';
import { hashPassword } from '../src/crypto.js';
import { createPool, migrate } from '../src/db.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const servers = [];
const SCHEMA = 'gota_login_lock_test';
let pool;

async function serve(options = {}) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey: Buffer.alloc(32, 7), allowedHosts: [host], log() {}, ...options }));
  servers.push(server);
  return `http://${host}`;
}

const attempt = async (origin, username, password = 'wrong-password', headers = {}) =>
  (
    await fetch(`${origin}/api/login`, {
      method: 'POST',
      headers: { 'x-gota': '1', 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ username, password }),
    })
  ).status;

before(async () => {
  if (skip) return;
  // Its own schema, never "public": the other server tests drop public, and this file must be safe
  // to run against a database that holds anything else.
  const admin = createPool(url);
  await admin.query(`drop schema if exists ${SCHEMA} cascade; create schema ${SCHEMA}`);
  await admin.end();
  const inSchema = new URL(url);
  inSchema.searchParams.set('options', `-c search_path=${SCHEMA}`);
  pool = createPool(inSchema.toString());
  await migrate(pool);
  await pool.query('insert into app_user (username, password_hash) values ($1, $2)', ['ana', await hashPassword('a-long-password')]);
});

after(async () => {
  servers.forEach((server) => (server.close(), server.closeAllConnections()));
  await pool?.query(`drop schema if exists ${SCHEMA} cascade`);
  await pool?.end();
});

test('the lock survives a restart of the server', { skip }, async () => {
  await pool.query('delete from login_failure');
  const before = await serve();
  for (let i = 0; i < 5; i += 1) assert.equal(await attempt(before, 'locked-name'), 401);
  assert.equal(await attempt(before, 'locked-name'), 429);
  // A new app on the same database is what a restart is: nothing is left in memory.
  const after = await serve();
  assert.equal(await attempt(after, 'locked-name'), 429);
});

test('a right password does not wipe what the address has earned, and clears the name', { skip }, async () => {
  await pool.query('delete from login_failure');
  const origin = await serve();
  for (let i = 0; i < 3; i += 1) assert.equal(await attempt(origin, 'ana'), 401);
  assert.equal(await attempt(origin, 'ana', 'a-long-password'), 200);
  const { rows } = await pool.query('select key, failures from login_failure order by key');
  assert.deepEqual(rows.map((r) => r.key), [`ip:127.0.0.1`]);
  assert.equal(rows[0].failures, 3);
});

test('one address is locked after 20 failures, whatever names it tries', { skip }, async () => {
  await pool.query('delete from login_failure');
  const origin = await serve();
  for (let i = 0; i < 20; i += 1) assert.equal(await attempt(origin, `guess-${i}`), 401);
  // A name never tried before, and the real one with its right password, are both turned away.
  assert.equal(await attempt(origin, 'guess-new'), 429);
  assert.equal(await attempt(origin, 'ana', 'a-long-password'), 429);
});

test('X-Forwarded-For is ignored unless the connection comes from a trusted proxy', { skip }, async () => {
  await pool.query('delete from login_failure');
  const open = await serve();
  for (let i = 0; i < 20; i += 1) await attempt(open, `a-${i}`, 'wrong-password', { 'x-forwarded-for': `203.0.113.${i}` });
  // Forged addresses did not spread the failures: they all counted against the real one.
  assert.equal(await attempt(open, 'ana', 'a-long-password', { 'x-forwarded-for': '198.51.100.9' }), 429);

  await pool.query('delete from login_failure');
  const behindProxy = await serve({ trustedProxies: ['127.0.0.1'] });
  for (let i = 0; i < 20; i += 1) await attempt(behindProxy, `b-${i}`, 'wrong-password', { 'x-forwarded-for': '203.0.113.5' });
  // Another visitor, as the proxy saw it, is not locked by the first one's failures.
  assert.equal(await attempt(behindProxy, 'ana', 'a-long-password', { 'x-forwarded-for': '198.51.100.9' }), 200);
  assert.equal(await attempt(behindProxy, 'ana', 'a-long-password', { 'x-forwarded-for': '203.0.113.5' }), 429);
});

test('the lock lifts once its time has passed', { skip }, async () => {
  await pool.query('delete from login_failure');
  const origin = await serve();
  for (let i = 0; i < 5; i += 1) await attempt(origin, 'ana');
  assert.equal(await attempt(origin, 'ana', 'a-long-password'), 429);
  await pool.query(`update login_failure set lock_until = now() - interval '1 second'`);
  assert.equal(await attempt(origin, 'ana', 'a-long-password'), 200);
});

// These need no database.
const requestFrom = (peer, forwarded) => ({ socket: { remoteAddress: peer }, headers: forwarded ? { 'x-forwarded-for': forwarded } : {} });

test('the client address is the connection’s, unless a trusted proxy vouches for another', () => {
  const read = clientAddressReader(['172.28.0.0/24', '::1']);
  assert.equal(read(requestFrom('203.0.113.7', '1.2.3.4')), '203.0.113.7');
  assert.equal(read(requestFrom('::ffff:172.28.0.3', '198.51.100.9')), '198.51.100.9');
  // The visitor's own entries come first; the proxy's is last.
  assert.equal(read(requestFrom('172.28.0.3', '6.6.6.6, 198.51.100.9')), '198.51.100.9');
  assert.equal(read(requestFrom('172.28.0.3', 'not an address')), '172.28.0.3');
  assert.equal(read(requestFrom('172.28.0.3')), '172.28.0.3');
  assert.equal(read(requestFrom('::1', '2001:db8::1')), '2001:db8::1');
  assert.equal(clientAddressReader()(requestFrom('172.28.0.3', '198.51.100.9')), '172.28.0.3');
});

test('a bad trusted proxy setting stops the server instead of trusting everyone', () => {
  assert.throws(() => clientAddressReader(['all']), /not an address or range/);
});
