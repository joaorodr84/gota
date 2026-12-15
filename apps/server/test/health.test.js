import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { createApp } from '../src/app.js';

const servers = [];
after(() => servers.forEach((server) => (server.close(), server.closeAllConnections())));

// A stand-in for the pool: these tests need no Postgres, so they always run.
async function serve(pool) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.on('request', await createApp({ pool, fileKey: Buffer.alloc(32, 7), allowedHosts: ['gota.example'], log() {} }));
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

test('health answers 200 with no body when the database answers, whatever the Host', async () => {
  const origin = await serve({ query: async () => ({ rows: [{}] }) });
  const response = await fetch(`${origin}/health`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal([...response.headers.keys()].some((name) => /server|version|powered/.test(name)), false);
});

test('health answers 503, and says nothing about why, when the database fails', async () => {
  const origin = await serve({
    query: async () => {
      throw new Error('password authentication failed for user "gota"');
    },
  });
  const response = await fetch(`${origin}/health`);
  assert.equal(response.status, 503);
  assert.equal(await response.text(), '');
});

test('health answers 503 when the database hangs', async () => {
  const origin = await serve({ query: () => new Promise(() => {}) });
  assert.equal((await fetch(`${origin}/health`)).status, 503);
});

test('only /health is open: the rest still needs the right Host', async () => {
  const origin = await serve({ query: async () => ({ rows: [{}] }) });
  assert.equal((await fetch(`${origin}/health/extra`)).status, 421);
  assert.equal((await fetch(`${origin}/api/me`)).status, 421);
});

test('every answer carries the security headers, errors and static files included', async () => {
  const origin = await serve({ query: async () => ({ rows: [{}] }) });
  // A wrong Host is refused (421) before anything else; the headers must be there on that too.
  for (const response of [await fetch(`${origin}/health`), await fetch(`${origin}/`), await fetch(`${origin}/api/me`)]) {
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
  }
});
