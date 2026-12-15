import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { request } from 'node:http';
import { after, test } from 'node:test';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/crypto.js';

const servers = [];
after(() => servers.forEach((server) => (server.close(), server.closeAllConnections())));

// A stand-in pool that knows one user, so these tests need no Postgres and always run.
const hash = await hashPassword('a-long-password');
const pool = { query: async (sql) => ({ rows: /from app_user where username/.test(sql) ? [{ id: 1, password_hash: hash }] : [] }) };

async function serve(options) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey: Buffer.alloc(32, 7), allowedHosts: [host], log() {}, ...options }));
  servers.push(server);
  return `http://${host}`;
}

const login = (origin, headers = {}) =>
  fetch(`${origin}/api/login`, {
    method: 'POST',
    headers: { 'x-gota': '1', 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ username: 'ana', password: 'a-long-password' }),
  });

test('with GOTA_SECURE_COOKIES the session cookie is Secure', async () => {
  const response = await login(await serve({ secureCookies: true }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), /; Secure$/);
});

test('a visitor cannot make the cookie Secure or not with X-Forwarded-Proto', async () => {
  const plain = await login(await serve({ secureCookies: false }), { 'x-forwarded-proto': 'https' });
  assert.doesNotMatch(plain.headers.get('set-cookie'), /Secure/);
  const secure = await login(await serve({ secureCookies: true }), { 'x-forwarded-proto': 'http' });
  assert.match(secure.headers.get('set-cookie'), /; Secure$/);
});

test('a wrong Host is refused, also when it is the proxy’s public name sent to the wrong place', async () => {
  const origin = await serve({});
  for (const host of ['evil.example', 'gota.example', `${new URL(origin).host}.evil.example`]) {
    const status = await new Promise((resolve) => {
      request(`${origin}/api/me`, { headers: { host } }, (r) => resolve(r.statusCode)).end();
    });
    assert.equal(status, 421, host);
  }
});

test('every response carries the policy headers the proxy leaves to the server', async () => {
  const response = await fetch(`${await serve({})}/health`);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
});

test('the Caddyfile sets HSTS, forwards to the server and trusts no other proxy', async () => {
  const caddyfile = (await readFile(new URL('../../../deploy/Caddyfile', import.meta.url), 'utf8'))
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
  assert.match(caddyfile, /Strict-Transport-Security "max-age=31536000"/);
  assert.match(caddyfile, /reverse_proxy server:6074/);
  assert.doesNotMatch(caddyfile, /trusted_proxies|includeSubDomains|preload/);
  assert.match(caddyfile, /^\{\$GOTA_DOMAIN\} \{/m);
});
