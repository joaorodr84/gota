// The real pages, driven in a DOM (jsdom), against the real server and a real database full of
// invented data: sign in with a password and a two-factor code, look at the pages, download the
// account, delete it. It is not a browser (no layout, no styles), but it runs the same page code
// against the same routes, which the other tests do separately and never together (GOTA-93).
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createApp } from '../src/app.js';
import { migrate } from '../src/db.js';
import { claimInstance } from '../src/environment.js';
import { seedStaging } from '../src/staging-seed.js';
import { exampleWorkbook } from './make-xlsx.js';
import { codeAt, fromBase32, stepAt } from '../src/totp.js';
import { schemaPool } from './seed.js';

register('../../web/test/shared-loader.mjs', import.meta.url);

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const KEY = Buffer.alloc(32, 3);
const PASSWORD = 'an-invented-password';
let db;
let server;
let origin;
let window;
let accounts;
// The page code replaces the global fetch below; the stand-in for it needs the real one.
const realFetch = fetch;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, what) {
  for (let i = 0; i < 100; i += 1) {
    if (check()) return;
    await wait(30);
  }
  throw new Error(`Timed out waiting for ${what}. The page says: ${text().slice(0, 200)}`);
}
const text = () => window.document.getElementById('app').textContent;
const type = (input, value) => { input.value = value; };
const submit = (form) => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

before(async () => {
  if (skip) return;
  db = await schemaPool(url, 'gota_e2e_test');
  await claimInstance(db.pool, 'staging');
  await migrate(db.pool);
  accounts = await seedStaging({ pool: db.pool, fileKey: KEY, environment: 'staging', password: PASSWORD, access() {} });
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  origin = `http://${host}`;
  server.on('request', await createApp({ pool: db.pool, fileKey: KEY, allowedHosts: [host], environment: 'staging', log() {}, access() {} }));

  const html = await (await fetch(`${origin}/`)).text();
  window = new JSDOM(html, { url: `${origin}/`, pretendToBeVisual: true, virtualConsole: new VirtualConsole() }).window;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  // The browser's fetch, with its cookie: the page code calls fetch('/api/...') and keeps no token itself.
  let cookie = '';
  const browserFetch = async (path, options = {}) => {
    const body = typeof options.body?.arrayBuffer === 'function' ? Buffer.from(await options.body.arrayBuffer()) : options.body;
    const response = await realFetch(new URL(path, origin), { ...options, body, headers: { ...options.headers, ...(cookie && { cookie }) } });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.startsWith('gota_session=;') || /Max-Age=0/.test(set) ? '' : set.split(';')[0];
    return response;
  };
  const globals = {
    window, document: window.document, location: window.location, navigator: window.navigator, fetch: browserFetch,
    addEventListener: (...args) => window.addEventListener(...args), localStorage: window.localStorage,
    Node: window.Node, HTMLElement: window.HTMLElement, Element: window.Element, FormData: window.FormData,
  };
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  await import('../../web/public/js/main.js');
});

after(async () => {
  server?.close();
  server?.closeAllConnections();
  await db?.drop();
  await db?.pool.end();
});

test('the sign-in page asks for a code only after the password is right, and a wrong code is refused', { skip }, async () => {
  await until(() => window.document.querySelector('form input[name=username]'), 'the sign-in form');
  const form = window.document.querySelector('form');
  const [username, password] = [form.querySelector('[name=username]'), form.querySelector('[name=password]')];
  const code = form.querySelector('[name=code]');
  assert.equal(code.closest('label').hidden, true);
  type(username, 'staging-ana');
  type(password, PASSWORD);
  submit(form);
  await until(() => code.closest('label').hidden === false, 'the code field');
  type(code, '000000');
  submit(form);
  await until(() => /errado|wrong/i.test(form.querySelector('[role=alert]').textContent), 'the wrong-code message');
  assert.equal(window.document.querySelector('nav'), null);
});

test('with a right code the pages open, in staging, with the invented data', { skip }, async () => {
  const form = window.document.querySelector('form');
  const secret = fromBase32(accounts['staging-ana'].secret);
  type(form.querySelector('[name=password]'), PASSWORD);
  type(form.querySelector('[name=code]'), codeAt(secret, stepAt(Date.now())));
  submit(form);
  await until(() => window.document.querySelector('nav'), 'the app after signing in');
  assert.equal(window.document.querySelectorAll('nav a').length, 7);
  assert.equal(window.document.querySelectorAll('.environment-banner').length, 1, 'staging says what it is');
  for (const name of ['results', 'reports', 'medication', 'people', 'settings', 'account']) {
    window.location.hash = `#/${name}`;
    await until(() => window.document.querySelector(`nav a[aria-current][href="#/${name}"]`) && text().length > 60, `the ${name} page`);
    assert.doesNotMatch(text(), /false|true|undefined|null|NaN|\[object /, name);
  }
  window.location.hash = '#/people';
  await until(() => text().includes('Pessoa Exemplo'), 'the invented person');
  assert.ok(!text().includes('Pessoa de Teste'), "another user's person is not on this page");
});

test('the account page offers the download, and refuses a delete with the wrong name', { skip }, async () => {
  window.location.hash = '#/account';
  await until(() => window.document.querySelector('a[href="/api/me/export"]'), 'the download link');
  const forms = [...window.document.querySelectorAll('form')];
  const del = forms.find((f) => f.querySelector('button.danger'));
  assert.ok(del, 'the delete form is there');
  const [name, password] = del.querySelectorAll('input');
  type(name, 'someone-else');
  type(password, PASSWORD);
  submit(del);
  await until(() => del.querySelector('[role=status]').textContent.length > 0, 'the refusal');
  assert.equal((await db.pool.query(`select count(*)::int as n from app_user where username = 'staging-ana'`)).rows[0].n, 1);
});

test('a workbook is uploaded on the page, a medicine with no time of day is asked about, and saved as weekly (GOTA-58)', { skip }, async () => {
  window.location.hash = '#/medication/import';
  await until(() => window.document.querySelector('input[type=file]'), 'the import tab');
  const input = window.document.querySelector('input[type=file]');
  const file = new window.File([exampleWorkbook()], 'exemplo.xlsx');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  await until(() => text().includes('Inventazol'), 'the preview');
  const rows = [...window.document.querySelectorAll('#app .stack')].filter((r) => r.textContent.includes('Inventazol'));
  assert.equal(rows.length, 1, 'only the medicine with no time of day is asked about');
  assert.equal(window.document.querySelectorAll('main select').length, 1);
  const [kind, amount] = [rows[0].querySelector('select'), rows[0].querySelector('input[type=number]')];
  assert.equal(kind.value, 'needed');
  assert.equal(amount.hidden, true, 'the amount is hidden while it stays as needed');
  const save = [...window.document.querySelectorAll('button.primary')].find((b) => b.closest('p'));
  const click = () => save.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  // Weekly with no amount is not sent: the page says which one.
  kind.value = 'weekly';
  kind.dispatchEvent(new window.Event('change'));
  assert.equal(amount.hidden, false);
  click();
  await until(() => /Inventazol/.test(window.document.querySelector('[role=alert]')?.textContent ?? ''), 'the missing amount message');
  const person = (await (await globalThis.fetch('/api/people')).json())[0];
  const before = (await (await globalThis.fetch(`/api/people/${person.id}/medication`)).json()).medicines.length;
  amount.value = '1';
  click();
  await until(() => window.document.querySelector('[role=status]')?.textContent.length > 0, 'the saved message');
  const saved = (await (await globalThis.fetch(`/api/people/${person.id}/medication`)).json()).medicines;
  assert.deepEqual(saved.find((m) => m.name.startsWith('Inventazol')).schedule, { kind: 'weekly', amount: 1 });
  assert.ok(saved.length > before);
});

test('the download really holds the account, and then the delete form removes it', { skip }, async () => {
  window.location.hash = '#/account';
  await until(() => window.document.querySelector('button.danger'), 'the account page');
  const exported = await (await globalThis.fetch('/api/me/export')).json();
  assert.equal(exported.account.username, 'staging-ana');
  assert.equal(exported.people[0].reports.length, 3);
  assert.equal(exported.people[0].files.length, 3);
  const del = [...window.document.querySelectorAll('form')].find((f) => f.querySelector('button.danger'));
  const [name, password] = del.querySelectorAll('input');
  type(name, 'staging-ana');
  type(password, PASSWORD);
  submit(del);
  for (let i = 0; i < 100; i += 1) {
    const { n } = (await db.pool.query(`select count(*)::int as n from app_user where username = 'staging-ana'`)).rows[0];
    if (n === 0) break;
    await wait(30);
  }
  assert.equal((await db.pool.query(`select count(*)::int as n from app_user where username = 'staging-ana'`)).rows[0].n, 0);
  assert.equal((await db.pool.query(`select count(*)::int as n from person where user_id not in (select id from app_user)`)).rows[0].n, 0);
  // The other account is untouched.
  assert.equal((await db.pool.query(`select count(*)::int as n from app_user where username = 'staging-rui'`)).rows[0].n, 1);
});
