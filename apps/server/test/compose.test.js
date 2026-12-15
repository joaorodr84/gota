import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// No Docker or YAML parser here: the file is cut into its services by indentation and the rules that
// would be easy to undo by accident are checked as text. `docker compose config` is the real check
// and is run by CI (GOTA-78).
// Git on Windows checks the file out with CRLF line ends; the patterns below are written for LF.
const text = (await readFile(new URL('../../../docker-compose.prod.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const body = text.replace(/^[ \t]*#.*\n/gm, '');

function service(name) {
  const servicesAt = body.indexOf('\nservices:\n');
  const rest = body.slice(servicesAt + '\nservices:\n'.length);
  const parts = rest.split(/^  (?=[a-z]+:\s*$)/m);
  const part = parts.find((p) => p.startsWith(`${name}:`));
  assert.ok(part, `service ${name} exists`);
  // Up to the next top-level key (networks:, volumes:), which is the end of the last service.
  return part.split(/\n(?=\S)/)[0];
}

test('the database publishes no port and sits only on the internal network', () => {
  const db = service('db');
  assert.doesNotMatch(db, /^\s+ports:/m);
  assert.match(db, /networks: \[backend\]/);
  assert.match(body, /backend:\n\s+internal: true/);
});

test('only the proxy publishes ports', () => {
  assert.doesNotMatch(service('server'), /^\s+ports:/m);
  assert.match(service('proxy'), /^\s+ports:/m);
});

test('the server listens on every address, with secure cookies and one allowed host', () => {
  const server = service('server');
  assert.match(server, /HOST: 0\.0\.0\.0/);
  assert.match(server, /GOTA_SECURE_COOKIES: "1"/);
  assert.match(server, /GOTA_ALLOWED_HOSTS: \$\{GOTA_DOMAIN:\?/);
});

test('every secret comes from the host and a missing one stops the start', () => {
  assert.match(body, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:\?/);
  assert.match(body, /GOTA_FILE_KEY: \$\{GOTA_FILE_KEY:\?/);
  // A literal 64-hex key or a password written into the file would defeat the point.
  assert.doesNotMatch(body, /[0-9a-f]{32,}/i);
});

test('every service restarts, is health checked or waits for one, and rotates its logs', () => {
  for (const name of ['db', 'server', 'proxy']) {
    const part = service(name);
    assert.match(part, /restart: unless-stopped/, `${name} restarts`);
    assert.match(part, /logging: \*logging/, `${name} rotates logs`);
  }
  assert.match(service('db'), /healthcheck:/);
  assert.match(service('proxy'), /healthcheck:/);
  assert.match(service('server'), /condition: service_healthy/);
  assert.match(text, /max-size: 10m/);
  assert.match(text, /max-file: "5"/);
});

test('the certificates and the database each have a volume', () => {
  assert.match(body, /gota-db:\/var\/lib\/postgresql\/data/);
  assert.match(body, /caddy-data:\/data/);
  assert.match(body, /^volumes:\n\s+gota-db:\n\s+caddy-data:/m);
});

test('prod.env is ignored by git and by the image', async () => {
  for (const name of ['.gitignore', '.dockerignore']) {
    const entries = (await readFile(new URL(`../../../${name}`, import.meta.url), 'utf8')).split(/\r?\n/);
    assert.ok(entries.includes('*.env'), `${name} ignores *.env`);
  }
});
