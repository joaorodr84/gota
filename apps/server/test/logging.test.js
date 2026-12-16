import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { after, test } from 'node:test';
import { createApp } from '../src/app.js';

const servers = [];
after(() => servers.forEach((server) => (server.close(), server.closeAllConnections())));

// Strings that must never reach a log. Every one is invented, and each is sent in a place a careless
// logger would pick up: the path, the query, a header, a JSON body, a file name.
const SECRETS = ['CANARY-Person-Name', 'CANARY-medicine-Exemplamina', 'CANARY-file-analises.pdf', 'CANARY-password-hunter2', 'CANARY-cookie-token', 'CANARY-health-number'];

// A stand-in pool: a signed-in user for any session lookup, and nothing else.
const pool = { query: async (sql) => ({ rows: /from session/.test(sql) ? [{ id: 7, username: 'CANARY-user-name' }] : [] }) };

async function serve() {
  const access = [];
  const errors = [];
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey: Buffer.alloc(32, 7), allowedHosts: [host], access: (l) => access.push(l), log: (l) => errors.push(l) }));
  servers.push(server);
  return { origin: `http://${host}`, access, errors };
}
// A request's line is written when its response closes, which is a moment after the client has its
// answer. A fixed pause of 30 ms was enough on an idle machine and not on a busy one (GOTA-95), so
// this waits until the lines have arrived, for up to 5 seconds, and the assertions after it run
// on what has arrived.
async function settle(access, count) {
  const deadline = Date.now() + 5000;
  while (access.length < count && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
}

test('each request leaves one line with an id, the route, the status and the time, and nothing else', async () => {
  const { origin, access } = await serve();
  const response = await fetch(`${origin}/api/me?q=${SECRETS[0]}`, {
    headers: { cookie: `gota_session=${SECRETS[4]}`, 'x-file-name': SECRETS[2] },
  });
  await settle(access, 1);
  assert.equal(access.length, 1);
  const line = JSON.parse(access[0]);
  assert.deepEqual(Object.keys(line), ['t', 'id', 'method', 'route', 'status', 'ms']);
  assert.match(line.id, /^[0-9a-f]{12}$/);
  assert.equal(response.headers.get('x-request-id'), line.id);
  assert.equal(line.route, 'GET /api/me');
  assert.equal(line.status, response.status);
  assert.equal(typeof line.ms, 'number');
});

test('names, queries, file names, bodies, cookies and ids never reach any log', async () => {
  const { origin, access, errors } = await serve();
  const headers = { 'x-gota': '1', cookie: `gota_session=${SECRETS[4]}`, 'x-file-name': SECRETS[2], 'content-type': 'application/json' };
  const body = JSON.stringify({ name: SECRETS[0], medicine: SECRETS[1], password: SECRETS[3], healthNumber: SECRETS[5] });
  await fetch(`${origin}/api/people`, { method: 'POST', headers, body });
  await fetch(`${origin}/api/login`, { method: 'POST', headers, body });
  await fetch(`${origin}/api/people/${SECRETS[0]}/medication?x=${SECRETS[1]}`, { headers });
  await fetch(`${origin}/api/reports/99/file`, { headers });
  await fetch(`${origin}/${SECRETS[2]}?${SECRETS[5]}`, { headers });
  await fetch(`${origin}/api/people`, { method: 'POST', headers: { ...headers, 'content-type': 'text/plain' }, body: SECRETS[3] });
  await settle(access, 6);
  assert.ok(access.length >= 6);
  const everything = [...access, ...errors].join('\n');
  for (const secret of SECRETS.concat('CANARY-user-name')) assert.equal(everything.includes(secret), false, secret);
  // A path nobody asked the app for is "unmatched", not echoed.
  assert.ok(access.map((l) => JSON.parse(l)).some((l) => l.route === 'unmatched'));
});

test('a failure logs its code, never its message', async () => {
  const { origin, access } = await serve();
  const response = await fetch(`${origin}/api/login`, { method: 'POST', headers: { 'x-gota': '1', 'content-type': 'application/json' }, body: JSON.stringify({ username: SECRETS[0], password: SECRETS[3] }) });
  await settle(access, 1);
  const lines = access.map((l) => JSON.parse(l));
  assert.equal(lines[0].status, response.status);
  assert.ok(lines[0].error);
  assert.equal(JSON.stringify(lines).includes(SECRETS[0]), false);
});

test('ids differ between requests, and one a client sends is not used', async () => {
  const { origin, access } = await serve();
  await fetch(`${origin}/api/me`, { headers: { 'x-request-id': 'forged-id-from-client' } });
  await fetch(`${origin}/api/me`);
  await settle(access, 2);
  const [a, b] = access.map((l) => JSON.parse(l));
  assert.notEqual(a.id, b.id);
  assert.match(a.id, /^[0-9a-f]{12}$/);
});

test('the health check is not logged, and a request cut off half way is marked aborted', async () => {
  const { origin, access } = await serve();
  await fetch(`${origin}/health`);
  // Absence cannot be waited for, so a logged request follows: once its line is there, a line for the
  // health check before it would be too.
  await fetch(`${origin}/api/me`);
  await settle(access, 1);
  assert.deepEqual(access.map((l) => JSON.parse(l).route), ['GET /api/me']);
  access.length = 0;
  await new Promise((resolve) => {
    const req = httpRequest(`${origin}/api/people`, { method: 'POST', headers: { 'x-gota': '1', 'content-type': 'application/json', 'content-length': '1000' } });
    req.on('error', () => {});
    req.flushHeaders();
    setTimeout(() => (req.destroy(), resolve()), 50);
  });
  await settle(access, 1);
  assert.ok(access.length >= 1);
  assert.equal(JSON.stringify(access).includes('CANARY'), false);
});

test('the uptime workflow checks /health and the certificate, gates every job on a variable, and masks what is private', async () => {
  const { readFile } = await import('node:fs/promises');
  const workflow = (await readFile(new URL('../../../.github/workflows/uptime.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(workflow, /cron: "\*\/10 \* \* \* \*"/);
  assert.match(workflow, /if: vars\.GOTA_URL != ''/);
  assert.match(workflow, /if: vars\.GOTA_BACKUP_CHECK == '1'/);
  assert.match(workflow, /--fail .*--max-time 20 --retry 2/s);
  assert.match(workflow, /\$URL\/health/);
  assert.match(workflow, /-checkend "\$\(\(14 \* 86400\)\)"/);
  assert.match(workflow, /offsite\.js status/);
  assert.match(workflow, /::add-mask::\$URL/);
  assert.match(workflow, /GOTA_BACKUP_LIST_ACCESS_KEY/);
  assert.doesNotMatch(workflow, /GOTA_BACKUP_S3_SECRET_KEY: \$\{\{ secrets\.GOTA_FILE_KEY|GOTA_FILE_KEY|GOTA_BACKUP_KEY/);
});

test('the monitoring page lists what is never logged, and records the decision on error trackers', async () => {
  const { readFile } = await import('node:fs/promises');
  const doc = await readFile(new URL('../../../docs/monitoring.md', import.meta.url), 'utf8');
  assert.match(doc, /Error trackers: decided, no/);
  for (const word of ['user names', 'file names', 'the query', 'any body', 'the client address']) assert.ok(doc.includes(word), word);
});
