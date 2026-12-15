import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { after, test } from 'node:test';
import { createApp } from '../src/app.js';
import { applyServerLimits, createGate, LIMITS, ocrGate, parseGate, withTimeout } from '../src/limits.js';
import { ocrPdf } from '../src/scan.js';
import { readWorkbook } from '../src/xlsx.js';
import { affideaPdf } from './make-pdf.js';
import { zip } from './make-xlsx.js';

const MIB = 1024 * 1024;
const servers = [];
after(() => servers.forEach((server) => (server.close(), server.closeAllConnections())));

// A signed-in user from a stand-in pool, so no Postgres is needed and these always run.
const pool = { query: async (sql) => ({ rows: /from session/.test(sql) ? [{ id: 1, username: 'ana' }] : [] }) };
async function serve() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey: Buffer.alloc(32, 7), allowedHosts: [host], log() {} }));
  servers.push(server);
  return `http://${host}`;
}
const post = (origin, path, body, type = 'application/pdf') =>
  fetch(`${origin}${path}`, { method: 'POST', headers: { 'x-gota': '1', 'content-type': type, cookie: 'gota_session=abc' }, body });

test('the numbers are the ones the documentation states', () => {
  assert.deepEqual(
    { ...LIMITS },
    {
      jsonBytes: 100_000, fileBytes: 10 * MIB, importBytes: 2 * MIB, workbookUnpackedBytes: 40 * MIB, pdfPages: 40,
      headerBytes: 16 * 1024, headersSeconds: 15, requestSeconds: 120, parseSeconds: 20, ocrSeconds: 150,
      parsesAtOnce: 2, ocrAtOnce: 1, connections: 200,
    },
  );
});

test('the server is given its timeouts and connection limit', () => {
  const server = {};
  applyServerLimits(server);
  assert.deepEqual(server, { headersTimeout: 15_000, requestTimeout: 120_000, maxConnections: 200 });
});

// Sends only the headers of an upload that says it is `bytes` long, and reports the answer. The
// answer must come without the body: that is what "refused from its declared size" means.
const declared = (origin, path, bytes) =>
  new Promise((resolve, reject) => {
    const req = request(`${origin}${path}`, {
      method: 'POST',
      headers: { 'x-gota': '1', 'content-type': 'application/pdf', 'content-length': bytes, cookie: 'gota_session=abc' },
    }, (response) => {
      let text = '';
      response.on('data', (chunk) => (text += chunk));
      response.on('end', () => (req.destroy(), resolve({ status: response.statusCode, body: text })));
    });
    req.on('error', reject);
    req.flushHeaders();
  });

test('a file over 10 MB is refused from its declared size, and a JSON body over 100 KB too', async () => {
  const origin = await serve();
  const big = await declared(origin, '/api/parse', 10 * MIB + 1);
  assert.equal(big.status, 413);
  assert.match(big.body, /too_large/);
  assert.equal((await declared(origin, '/api/workbook/parse', 10 * MIB + 1)).status, 413);
  assert.equal((await declared(origin, '/api/guides/parse', 2_000_000_000)).status, 413);
  const json = await post(origin, '/api/login', JSON.stringify({ username: 'a', password: 'x'.repeat(100_001) }), 'application/json');
  assert.equal(json.status, 413);
});

test('a report data file over 2 MB is refused', async () => {
  const origin = await serve();
  const response = await post(origin, '/api/import/preview', JSON.stringify({ data: 'x'.repeat(2 * MIB) }), 'application/json');
  assert.equal(response.status, 413);
});

test('a gate lets two run and refuses the third at once, and frees its place after success or failure', async () => {
  const gate = createGate(2);
  const release = [];
  const held = () => gate.run(() => new Promise((resolve) => release.push(resolve)));
  const [a, b] = [held(), held()];
  await assert.rejects(gate.run(async () => 1), (error) => error.status === 503 && error.code === 'busy' && error.headers['retry-after'] === '10');
  assert.equal(gate.running, 2);
  release.forEach((resolve) => resolve());
  await Promise.all([a, b]);
  assert.equal(await gate.run(async () => 'again'), 'again');
  await assert.rejects(gate.run(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(gate.running, 0);
});

test('with the parse places taken, a PDF is answered 503 busy with Retry-After, and read once one is free', async () => {
  const origin = await serve();
  const release = [];
  const holds = Array.from({ length: LIMITS.parsesAtOnce }, () => parseGate.run(() => new Promise((resolve) => release.push(resolve))));
  const pdf = affideaPdf({ alt: '80' });
  const busy = await post(origin, '/api/parse', pdf);
  assert.equal(busy.status, 503);
  assert.equal(busy.headers.get('retry-after'), '10');
  assert.equal((await busy.json()).error, 'busy');
  // The workbook preview shares the places.
  assert.equal((await post(origin, '/api/workbook/parse', Buffer.from('x'), 'application/octet-stream')).status, 503);
  release.forEach((resolve) => resolve());
  await Promise.all(holds);
  assert.notEqual((await post(origin, '/api/parse', pdf)).status, 503);
});

test('with the scan place taken, a scan is answered 503 busy before any program starts', async () => {
  const origin = await serve();
  let release;
  const hold = ocrGate.run(() => new Promise((resolve) => (release = resolve)));
  const busy = await post(origin, '/api/scan', affideaPdf({ alt: '80' }));
  assert.equal(busy.status, 503);
  assert.equal((await busy.json()).error, 'busy');
  release();
  await hold;
});

test('a read that takes too long is answered 422, and its timer does not keep the process alive', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 0.05), (error) => error.status === 422 && error.code === 'took_too_long');
  assert.equal(await withTimeout(Promise.resolve('fast'), 5), 'fast');
});

test('a scan that is past its deadline stops before the next program starts', async () => {
  // A negative budget is already over: nothing is spawned, so this needs neither Poppler nor tesseract.
  await assert.rejects(ocrPdf(Buffer.from('%PDF-'), 8, { seconds: -1 }), (error) => error.status === 422 && error.code === 'took_too_long');
});

test('a workbook that unpacks to more than 40 MB is refused, one under it is read', () => {
  const spaces = (mib) => ' '.repeat(mib * MIB);
  const parts = (mib) => [['xl/sharedStrings.xml', spaces(mib)], ['xl/_rels/workbook.xml.rels', spaces(mib)], ['xl/workbook.xml', spaces(mib)]];
  assert.deepEqual(readWorkbook(zip(parts(10))), []);
  assert.throws(() => readWorkbook(zip(parts(15))), /unpacks to too much/);
});
