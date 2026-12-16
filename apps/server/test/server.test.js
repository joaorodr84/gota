// Runs against a real Postgres: set TEST_DATABASE_URL to a database that may be wiped.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/crypto.js';
import { migrate } from '../src/db.js';
import { schemaPool } from './seed.js';
import { affideaPdf, makePdf } from './make-pdf.js';
import { exampleWorkbook } from './make-xlsx.js';
import { guidePages } from '../../parsers/test/guide-fixture.js';
import { readFile } from 'node:fs/promises';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const FILE_KEY = Buffer.alloc(32, 7);
let pool;
let scratch;
let server;
let origin;
let ana;
let rui;

async function call(cookie, method, path, { body, headers = {}, type } = {}) {
  const isJson = body && !Buffer.isBuffer(body);
  const response = await fetch(origin + path, {
    method,
    body: isJson ? JSON.stringify(body) : body,
    headers: {
      'x-gota': '1',
      ...(cookie && { cookie }),
      ...(body && { 'content-type': type ?? (isJson ? 'application/json' : 'application/pdf') }),
      ...headers,
    },
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  const json = response.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(bytes) : null;
  return { status: response.status, json, bytes, headers: response.headers };
}

const signIn = async (username, password = 'a-long-password') => {
  const response = await call(null, 'POST', '/api/login', { body: { username, password } });
  return response.headers.get('set-cookie')?.split(';')[0];
};

before(async () => {
  if (skip) return;
  // Its own schema, never "public": this file used to drop public, which would erase a real
  // database if TEST_DATABASE_URL pointed at one. The other server tests already do this.
  scratch = await schemaPool(url, 'gota_server_test');
  pool = scratch.pool;
  await migrate(pool);
  for (const name of ['ana', 'rui']) {
    await pool.query('insert into app_user (username, password_hash) values ($1, $2)', [
      name,
      await hashPassword('a-long-password'),
    ]);
  }
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  origin = `http://${host}`;
  server.on('request', await createApp({ pool, fileKey: FILE_KEY, allowedHosts: [host] }));
  ana = await signIn('ana');
  rui = await signIn('rui');
});

after(async () => {
  server?.close();
  server?.closeAllConnections();
  await scratch?.drop();
  await pool?.end();
});

test('nothing is reachable without signing in', { skip }, async () => {
  for (const path of ['/api/me', '/api/people', '/api/people/1/history', '/api/reports/1/file']) {
    assert.equal((await call(null, 'GET', path)).status, 401, path);
  }
});

test('the session cookie is unreadable to scripts and other sites', { skip }, async () => {
  const response = await call(null, 'POST', '/api/login', { body: { username: 'ana', password: 'a-long-password' } });
  assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
});

test('wrong passwords are refused and then locked out', { skip }, async () => {
  const attempt = () => call(null, 'POST', '/api/login', { body: { username: 'ghost', password: 'nope' } });
  for (let i = 0; i < 5; i += 1) assert.equal((await attempt()).status, 401);
  assert.equal((await attempt()).status, 429);
});

test('a change without the app header, or for another host, is refused', { skip }, async () => {
  const forged = await call(ana, 'POST', '/api/people', { body: { name: 'X' }, headers: { 'x-gota': '0' } });
  assert.equal(forged.status, 403);
  // fetch does not allow changing Host, so this one goes through node:http.
  const { request } = await import('node:http');
  const status = await new Promise((resolve) => {
    request(`${origin}/api/me`, { headers: { host: 'evil.example' } }, (r) => resolve(r.statusCode)).end();
  });
  assert.equal(status, 421);
});

test('a report is read, saved, listed and returned byte for byte', { skip }, async () => {
  const pdf = affideaPdf({ alt: '80' });
  const person = (await call(ana, 'POST', '/api/people', { body: { name: 'Pessoa Exemplo' } })).json;

  const preview = await call(ana, 'POST', '/api/parse', { body: pdf });
  assert.equal(preview.status, 200);
  assert.equal(preview.json.lab, 'affidea');
  assert.equal(preview.json.suggestedPersonId, person.id);

  const saved = await call(ana, 'POST', `/api/people/${person.id}/reports`, {
    body: pdf,
    headers: { 'x-file-name': encodeURIComponent('análises 2020.pdf') },
  });
  assert.equal(saved.status, 201);
  assert.equal((await call(ana, 'POST', `/api/people/${person.id}/reports`, { body: pdf })).status, 409);

  const history = (await call(ana, 'GET', `/api/people/${person.id}/history`)).json;
  assert.equal(history.reports[0].collectedOn, '2020-03-02');
  assert.equal(history.reports[0].fileName, 'análises 2020.pdf');
  assert.equal(history.results.find((r) => r.test === 'alt').number, 80);
  assert.equal(history.references.find((r) => r.test === 'alt').high, 49);

  const file = await call(ana, 'GET', `/api/reports/${saved.json.id}/file`);
  assert.deepEqual(file.bytes, pdf);
  const stored = await pool.query('select content from report_file where report_id = $1', [saved.json.id]);
  assert.ok(!stored.rows[0].content.includes('%PDF'), 'the file is encrypted in the database');
});

test('one user cannot see or touch another user’s data', { skip }, async () => {
  const [person] = (await call(ana, 'GET', '/api/people')).json;
  const report = (await call(ana, 'GET', `/api/people/${person.id}/history`)).json.reports[0];
  for (const [method, path, body] of [
    ['GET', `/api/people/${person.id}/history`],
    ['GET', `/api/people/${person.id}/export`],
    ['PATCH', `/api/people/${person.id}`, { name: 'Taken' }],
    ['DELETE', `/api/people/${person.id}`],
    ['POST', `/api/people/${person.id}/reports`, affideaPdf()],
    ['GET', `/api/reports/${report.id}/file`],
    ['DELETE', `/api/reports/${report.id}`],
  ]) {
    assert.equal((await call(rui, method, path, { body })).status, 404, `${method} ${path}`);
  }
  assert.deepEqual((await call(rui, 'GET', '/api/people')).json, []);
  assert.equal((await call(rui, 'POST', '/api/parse', { body: affideaPdf() })).json.suggestedPersonId, null);
});

test('a report with warnings needs a yes, and bad files are refused', { skip }, async () => {
  const [person] = (await call(ana, 'GET', '/api/people')).json;
  const odd = affideaPdf({
    date: '03/04/2021',
    extra: [{ x: 18, y: 500, text: 'Teste Novo' }, { x: 211, y: 500, text: '5' }],
  });
  const path = `/api/people/${person.id}/reports`;
  assert.equal((await call(ana, 'POST', path, { body: odd })).status, 409);
  assert.equal((await call(ana, 'POST', `${path}?acceptWarnings=1`, { body: odd })).status, 201);
  assert.equal((await call(ana, 'POST', path, { body: Buffer.from('hello') })).status, 415);
  assert.equal((await call(ana, 'POST', path, { body: Buffer.from('%PDF-broken') })).status, 422);
});

test('the reference choice is validated and kept', { skip }, async () => {
  const [person] = (await call(ana, 'GET', '/api/people')).json;
  const choice = { default: 'lab:affidea', tests: { alt: 'report' } };
  const updated = await call(ana, 'PATCH', `/api/people/${person.id}`, { body: { referenceChoice: choice } });
  assert.deepEqual(updated.json.referenceChoice, choice);
  const bad = { default: 'anything', tests: {} };
  assert.equal((await call(ana, 'PATCH', `/api/people/${person.id}`, { body: { referenceChoice: bad } })).status, 400);
});

test('deleting a report removes its file and keeps the lab’s limits', { skip }, async () => {
  const [person] = (await call(ana, 'GET', '/api/people')).json;
  const { reports } = (await call(ana, 'GET', `/api/people/${person.id}/history`)).json;
  for (const report of reports) assert.equal((await call(ana, 'DELETE', `/api/reports/${report.id}`)).status, 204);
  assert.equal((await pool.query('select count(*)::int as n from report_file')).rows[0].n, 0);
  assert.ok((await call(ana, 'GET', `/api/people/${person.id}/history`)).json.references.length > 0);
});

test('the theme is kept in the account and only its owner changes', { skip }, async () => {
  assert.equal((await call(ana, 'GET', '/api/me')).json.theme, 'gota');
  assert.equal((await call(ana, 'PATCH', '/api/me', { body: { theme: 'dark' } })).status, 200);
  assert.equal((await call(await signIn('ana'), 'GET', '/api/me')).json.theme, 'dark');
  assert.equal((await call(rui, 'GET', '/api/me')).json.theme, 'gota');
  assert.equal((await call(ana, 'PATCH', '/api/me', { body: { theme: 'pink' } })).status, 400);
  assert.equal((await call(null, 'PATCH', '/api/me', { body: { theme: 'dark' } })).status, 401);
});

test('a data file is previewed, saved once and has no PDF', { skip }, async () => {
  const data = JSON.parse(await readFile(new URL('../../../docs/report-data.example.json', import.meta.url), 'utf8'));
  const person = (await call(ana, 'POST', '/api/people', { body: { name: 'Pessoa Importada' } })).json;
  const path = `/api/people/${person.id}/import`;
  const preview = await call(ana, 'POST', '/api/import/preview', { body: { data } });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.json.reports[0].savedFor, []);

  assert.deepEqual((await call(ana, 'POST', path, { body: { data, fileName: 'x.json' } })).json, { saved: 1, earlier: 1, skipped: 0 });
  assert.deepEqual((await call(ana, 'POST', path, { body: { data } })).json, { saved: 0, earlier: 0, skipped: 1 });
  const history = (await call(ana, 'GET', `/api/people/${person.id}/history`)).json;
  assert.equal(history.reports[0].imported, true);
  assert.equal(history.results.length, 5);
  const [older, report] = history.reports;
  assert.equal(older.earlier, true);
  // The report of that date, once imported, takes the earlier value's place.
  const full = structuredClone(data);
  delete full.earlierResults;
  Object.assign(full.reports[0], { collectedOn: older.collectedOn, reportNumber: '0000002' });
  assert.equal((await call(ana, 'POST', path, { body: { data: full } })).json.saved, 1);
  const after = (await call(ana, 'GET', `/api/people/${person.id}/history`)).json;
  assert.deepEqual(after.reports.map((r) => r.earlier), [false, false]);
  await call(ana, 'DELETE', `/api/reports/${after.reports[0].id}`);
  assert.equal((await call(ana, 'GET', `/api/reports/${report.id}/file`)).status, 404);
  assert.equal((await call(rui, 'POST', path, { body: { data } })).status, 404);
  assert.equal((await call(ana, 'DELETE', `/api/reports/${report.id}`)).status, 204);

  data.reports[0].results[0].value = 140;
  assert.equal((await call(ana, 'POST', path, { body: { data } })).status, 409);
  assert.equal((await call(ana, 'POST', `${path}?acceptWarnings=1`, { body: { data } })).status, 201);
  data.reports[0].results[0].unit = 'g/L';
  const refused = await call(ana, 'POST', path, { body: { data } });
  assert.equal(refused.status, 422);
  assert.equal(refused.json.problems.length, 1);
});

test('changing the password signs out the other sessions', { skip }, async () => {
  const other = await signIn('rui');
  const changed = await call(rui, 'POST', '/api/password', {
    body: { current: 'a-long-password', next: 'another-long-password' },
  });
  assert.equal(changed.status, 204);
  assert.equal((await call(other, 'GET', '/api/me')).status, 401);
  assert.equal((await call(rui, 'GET', '/api/me')).status, 200);
  assert.equal((await call(rui, 'POST', '/api/logout')).status, 204);
  assert.equal((await call(rui, 'GET', '/api/me')).status, 401);
});

test('the default person is saved in the account, only for your own, and cleared with them', { skip }, async () => {
  const made = (await call(ana, 'POST', '/api/people', { body: { name: 'Pessoa Predefinida' } })).json;
  const set = (cookie, id) => call(cookie, 'PATCH', '/api/me', { body: { defaultPersonId: id } });
  // An earlier test changed rui's password and signed him out.
  assert.equal((await set(await signIn('rui', 'another-long-password'), made.id)).status, 404);
  assert.equal((await set(ana, made.id)).status, 200);
  const me = () => call(ana, 'GET', '/api/me').then((r) => r.json);
  assert.equal((await me()).defaultPersonId, made.id);
  // Changing the theme leaves it alone.
  await call(ana, 'PATCH', '/api/me', { body: { theme: 'dark' } });
  assert.equal((await me()).defaultPersonId, made.id);
  await call(ana, 'DELETE', `/api/people/${made.id}`);
  assert.equal((await me()).defaultPersonId, null);
});

const guidePdf = (options) => makePdf(guidePages(options)[0]);
const newPerson = async (cookie, name) => (await call(cookie, 'POST', '/api/people', { body: { name } })).json;

test('a prescription guide is saved once, sealed, and its codes stay out of the export', { skip }, async () => {
  const person = await newPerson(ana, 'Maria Exemplo');
  const pdf = guidePdf();
  const preview = await call(ana, 'POST', '/api/guides/parse', { body: pdf });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.json.warnings, []);

  const save = () => call(ana, 'POST', `/api/people/${person.id}/guides`, { body: pdf });
  const saved = await save();
  assert.equal(saved.status, 201);
  assert.equal((await save()).status, 409);

  const { json } = await call(ana, 'GET', `/api/people/${person.id}/medication`);
  assert.equal(json.prescriptions[0].accessCode, '000000');
  assert.equal(json.prescriptions[0].items.length, 2);
  assert.equal(json.prescriptions[0].hasFile, true);

  const { rows } = await pool.query('select sealed, file from prescription where id = $1', [saved.json.id]);
  for (const bytes of [rows[0].sealed, rows[0].file]) assert.ok(!bytes.toString('latin1').includes('Exemplamina'));
  const file = await call(ana, 'GET', `/api/prescriptions/${saved.json.id}/file`);
  assert.deepEqual(file.bytes, pdf);

  const exported = (await call(ana, 'GET', `/api/people/${person.id}/export`)).json.medication;
  assert.equal(exported.prescriptions.length, 1);
  assert.equal('accessCode' in exported.prescriptions[0], false);
  assert.equal('optionCode' in exported.prescriptions[0], false);

  const other = await signIn('rui', 'another-long-password');
  for (const [method, path] of [
    ['GET', `/api/people/${person.id}/medication`],
    ['GET', `/api/prescriptions/${saved.json.id}/file`],
    ['DELETE', `/api/prescriptions/${saved.json.id}`],
    ['POST', `/api/people/${person.id}/guides`],
  ]) {
    assert.equal((await call(other, method, path, { body: method === 'POST' ? pdf : undefined })).status, 404, path);
  }
  assert.equal((await call(ana, 'DELETE', `/api/prescriptions/${saved.json.id}`)).status, 204);
});

test('a lab report is not accepted as a guide', { skip }, async () => {
  assert.equal((await call(ana, 'POST', '/api/guides/parse', { body: affideaPdf() })).status, 422);
});

const exemplamina = {
  name: 'Exemplamina', strength: '20 mg', unitsPerPackage: 28, unitsAtHome: 10,
  schedule: { kind: 'daily', breakfast: 1, dinner: 0.5 },
};
const medication = async (cookie, person) => (await call(cookie, 'GET', `/api/people/${person.id}/medication`)).json;

test('medicines are saved, linked to guide items and keep the date they were counted', { skip }, async () => {
  const person = await newPerson(ana, 'Pessoa Medicada');
  const made = await call(ana, 'POST', `/api/people/${person.id}/medicines`, { body: exemplamina });
  assert.equal(made.status, 201);
  await call(ana, 'POST', `/api/people/${person.id}/guides`, { body: guidePdf({ number: '0000000000000000002' }) });

  let data = await medication(ana, person);
  assert.equal(data.prescriptions[0].items[0].medicineId, made.json.id);
  assert.equal(data.prescriptions[0].items[1].medicineId, null);
  const counted = data.medicines[0].atHome;
  assert.equal(counted.units, 10);

  const path = `/api/medicines/${made.json.id}`;
  await call(ana, 'PATCH', path, { body: { ...exemplamina, notes: 'nota', schedule: { kind: 'daily', breakfast: 2 } } });
  data = await medication(ana, person);
  assert.deepEqual(data.medicines[0].atHome, counted);
  assert.equal(data.medicines[0].changes.length, 1);

  await call(ana, 'PATCH', path, { body: { ...exemplamina, inUse: false } });
  assert.ok((await medication(ana, person)).medicines[0].stoppedOn);

  const other = await signIn('rui', 'another-long-password');
  assert.equal((await call(other, 'PATCH', path, { body: exemplamina })).status, 404);
  assert.equal((await call(other, 'DELETE', path)).status, 404);
  for (const bad of [{ ...exemplamina, name: ' ' }, { ...exemplamina, unitsAtHome: -1 }, { ...exemplamina, schedule: { kind: 'daily' } }]) {
    assert.equal((await call(ana, 'PATCH', path, { body: bad })).status, 400);
  }
  assert.equal((await call(ana, 'DELETE', path)).status, 204);
  data = await medication(ana, person);
  assert.equal(data.medicines.length, 0);
  assert.equal(data.prescriptions[0].items[0].medicineId, null);
});

test('a typed prescription is checked, saved once and edited without losing its items', { skip }, async () => {
  const person = await newPerson(ana, 'Pessoa Receitada');
  const item = { description: 'Exemplamina 20 mg', packages: 4, validUntil: '2031-01-01' };
  const body = { number: '0000 0000 0000 0000 003', issuedOn: '2030-01-01', doctor: 'Dr. Exemplo', accessCode: '000000', optionCode: '0000', items: [item] };
  const create = (json) => call(ana, 'POST', `/api/people/${person.id}/prescriptions`, { body: json });
  assert.equal((await create({ ...body, items: [] })).status, 400);
  assert.equal((await create({ ...body, items: [{ ...item, collectedBefore: 5 }] })).status, 400);
  assert.equal((await create({ ...body, items: [{ ...item, medicineId: 999999 }] })).status, 400);
  const made = await create(body);
  assert.equal(made.status, 201);
  assert.equal((await create({ ...body, number: '0000000000000000003' })).status, 409);

  const before = (await medication(ana, person)).prescriptions[0];
  const changed = await call(ana, 'PATCH', `/api/prescriptions/${made.json.id}`, {
    body: { ...body, items: [{ ...before.items[0], packages: 6 }] },
  });
  assert.equal(changed.status, 204);
  const after = (await medication(ana, person)).prescriptions[0];
  assert.equal(after.items[0].id, before.items[0].id);
  assert.equal(after.items[0].packages, 6);
  const other = await signIn('rui', 'another-long-password');
  assert.equal((await call(other, 'PATCH', `/api/prescriptions/${made.json.id}`, { body })).status, 404);
});

test('pharmacy visits cannot take more than was prescribed and leave with their prescription', { skip }, async () => {
  const person = await newPerson(ana, 'Pessoa Visitante');
  const prescription = await call(ana, 'POST', `/api/people/${person.id}/prescriptions`, {
    body: { issuedOn: '2030-01-01', items: [{ description: 'Exemplamina 20 mg', packages: 3, collectedBefore: 1, validUntil: '2031-01-01' }] },
  });
  const [item] = (await medication(ana, person)).prescriptions[0].items;
  const line = (packages) => ({ prescriptionId: prescription.json.id, itemId: item.id, packages });
  const visit = (items, date = '2020-01-01') => call(ana, 'POST', `/api/people/${person.id}/visits`, { body: { date, items } });
  assert.equal((await visit([line(3)])).status, 409);
  assert.equal((await visit([line(1), line(2)])).status, 409);
  assert.equal((await visit([line(1)], '2999-01-01')).status, 400);
  const made = await visit([line(1)]);
  assert.equal(made.status, 201);
  assert.equal((await visit([line(2)])).status, 409);
  // Correcting a visit does not count it twice.
  const path = `/api/visits/${made.json.id}`;
  assert.equal((await call(ana, 'PATCH', path, { body: { date: '2020-01-02', items: [line(2)] } })).status, 204);
  const other = await signIn('rui', 'another-long-password');
  assert.equal((await call(other, 'DELETE', path)).status, 404);
  await call(ana, 'DELETE', `/api/prescriptions/${prescription.json.id}`);
  assert.equal((await medication(ana, person)).visits.length, 0);
});

test('how early to warn is saved in the account, within limits', { skip }, async () => {
  assert.equal((await call(ana, 'GET', '/api/me')).json.warnDays, 14);
  assert.equal((await call(ana, 'PATCH', '/api/me', { body: { warnDays: 7, maxMonths: 3 } })).status, 200);
  const { json } = await call(ana, 'GET', '/api/me');
  assert.deepEqual([json.warnDays, json.maxMonths], [7, 3]);
  assert.equal((await call(ana, 'PATCH', '/api/me', { body: { warnDays: 500 } })).status, 400);
});

test('the health service number is sealed, and the table date ignores counting', { skip }, async () => {
  const person = await newPerson(ana, 'Pessoa Numerada');
  const path = `/api/people/${person.id}/health-number`;
  assert.equal((await call(ana, 'PUT', path, { body: { healthNumber: '000000000' } })).status, 204);
  assert.equal((await medication(ana, person)).healthNumber, '000000000');
  const { rows } = await pool.query('select sealed from person_private where person_id = $1', [person.id]);
  assert.ok(!rows[0].sealed.toString('latin1').includes('000000000'));
  const other = await signIn('rui', 'another-long-password');
  assert.equal((await call(other, 'PUT', path, { body: { healthNumber: '1' } })).status, 404);

  const made = await call(ana, 'POST', `/api/people/${person.id}/medicines`, { body: exemplamina });
  const first = (await medication(ana, person)).medicines[0].updatedOn;
  await call(ana, 'PATCH', `/api/medicines/${made.json.id}`, { body: { ...exemplamina, unitsAtHome: 3 } });
  assert.equal((await medication(ana, person)).medicines[0].updatedOn, first);
});

test('a workbook is previewed and saved once', { skip }, async () => {
  const person = await newPerson(ana, 'Pessoa Importada');
  const preview = await call(ana, 'POST', '/api/workbook/parse', { body: exampleWorkbook() });
  assert.equal(preview.status, 200);
  const save = () => call(ana, 'POST', `/api/people/${person.id}/workbook`, { body: preview.json });
  assert.deepEqual((await save()).json, { medicines: 3, prescriptions: 1 });
  assert.deepEqual((await save()).json, { medicines: 0, prescriptions: 0 });
  const data = await medication(ana, person);
  assert.equal(data.prescriptions[0].items[0].medicineId, data.medicines.find((m) => m.name === 'Exemplamina').id);
  assert.equal((await call(ana, 'POST', '/api/workbook/parse', { body: affideaPdf() })).status, 422);
  const other = await signIn('rui', 'another-long-password');
  assert.equal((await call(other, 'POST', `/api/people/${person.id}/workbook`, { body: preview.json })).status, 404);
});

test('a medicine the workbook gave no time of day for is saved as the preview asked, weekly or still as needed (GOTA-58)', { skip }, async () => {
  const person = await newPerson(ana, 'Pessoa Semanal');
  const preview = await call(ana, 'POST', '/api/workbook/parse', { body: exampleWorkbook() });
  const inventazol = preview.json.medicines.find((m) => m.key.startsWith('Inventazol'));
  // What the preview alone says: in use, no times, so it would be kept as needed.
  assert.equal(inventazol.inUse, true);
  assert.deepEqual(inventazol.schedule, { kind: 'needed', amount: 0 });
  assert.ok(preview.json.warnings.some((w) => w.type === 'as_needed' && w.name.startsWith('Inventazol')));
  // The page lets the person say "1 a week" before saving; the saved record must be that.
  const asked = { ...preview.json, medicines: preview.json.medicines.map((m) => (m === inventazol ? { ...m, schedule: { kind: 'weekly', amount: 1 } } : m)) };
  assert.equal((await call(ana, 'POST', `/api/people/${person.id}/workbook`, { body: asked })).status, 201);
  const saved = (await medication(ana, person)).medicines;
  assert.deepEqual(saved.find((m) => m.name.startsWith('Inventazol')).schedule, { kind: 'weekly', amount: 1 });
  // The others are untouched by it.
  assert.equal(saved.find((m) => m.name.startsWith('Exemplamina')).schedule.kind, 'daily');
  // A weekly one with no amount is refused, as it would be if typed in.
  const empty = await newPerson(ana, 'Pessoa Sem Quantidade');
  const bad = { ...asked, medicines: asked.medicines.map((m) => (m.key.startsWith('Inventazol') ? { ...m, schedule: { kind: 'weekly', amount: 0 } } : m)) };
  assert.equal((await call(ana, 'POST', `/api/people/${empty.id}/workbook`, { body: bad })).status, 400);
});

test('all of a person\'s medication moves to another person together, or not at all', { skip }, async () => {
  const wrong = await newPerson(ana, 'Pessoa Errada');
  const right = await newPerson(ana, 'Pessoa Certa');
  const made = await call(ana, 'POST', `/api/people/${wrong.id}/medicines`, { body: exemplamina });
  const pdf = guidePdf({ number: '0000000000000000009' });
  const saved = await call(ana, 'POST', `/api/people/${wrong.id}/guides`, { body: pdf });
  const prescription = (await medication(ana, wrong)).prescriptions[0];
  const line = prescription.items[0];
  await call(ana, 'POST', `/api/people/${wrong.id}/visits`, {
    body: { date: '2026-01-10', items: [{ prescriptionId: saved.json.id, itemId: line.id, packages: 1 }] },
  });
  const before = await medication(ana, wrong);

  const move = (cookie, from, to) => call(cookie, 'POST', `/api/people/${from.id}/medication/move`, { body: { to: to.id } });
  const other = await signIn('rui', 'another-long-password');
  assert.equal((await move(other, wrong, right)).status, 404);
  assert.equal((await move(ana, wrong, wrong)).status, 400);
  assert.equal((await call(ana, 'POST', `/api/people/${wrong.id}/medication/move`, { body: {} })).status, 400);

  // A prescription the target already has stops the whole move.
  const clash = await newPerson(ana, 'Pessoa Repetida');
  await call(ana, 'POST', `/api/people/${clash.id}/guides`, { body: pdf });
  assert.equal((await move(ana, wrong, clash)).status, 409);
  assert.equal((await medication(ana, wrong)).medicines.length, 1);
  assert.equal((await medication(ana, clash)).medicines.length, 0);

  const moved = await move(ana, wrong, right);
  assert.deepEqual(moved.json, { medicine: 1, prescription: 1, visit: 1 });
  const after = await medication(ana, right);
  assert.deepEqual(after.medicines, before.medicines);
  assert.deepEqual(after.prescriptions, before.prescriptions);
  assert.deepEqual(after.visits, before.visits);
  const empty = await medication(ana, wrong);
  assert.equal(empty.medicines.length + empty.prescriptions.length + empty.visits.length, 0);
  // The sealed guide opens for the new person.
  assert.deepEqual((await call(ana, 'GET', `/api/prescriptions/${saved.json.id}/file`)).bytes, pdf);
  assert.equal(made.status, 201);
});

test('all of a person\'s medication is deleted together, only by its owner', { skip }, async () => {
  const person = await newPerson(ana, 'Pessoa Limpa');
  const spare = await newPerson(ana, 'Pessoa Intacta');
  for (const p of [person, spare]) {
    await call(ana, 'POST', `/api/people/${p.id}/medicines`, { body: exemplamina });
    await call(ana, 'POST', `/api/people/${p.id}/guides`, { body: guidePdf({ number: '0000000000000000010' }) });
  }
  const other = await signIn('rui', 'another-long-password');
  assert.equal((await call(other, 'DELETE', `/api/people/${person.id}/medication`)).status, 404);
  assert.equal((await call(ana, 'DELETE', `/api/people/${person.id}/medication`)).status, 204);
  const gone = await medication(ana, person);
  assert.equal(gone.medicines.length + gone.prescriptions.length + gone.visits.length, 0);
  assert.equal((await medication(ana, spare)).prescriptions.length, 1);
});
