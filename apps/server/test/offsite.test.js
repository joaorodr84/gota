import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { dateOf, destinationFromEnv, folderDestination, nameFor, s3Destination, sign } from '../src/backup/destination.js';
import { checkNewest, expired, sendBackup, status } from '../src/backup/offsite.js';
import { schemaPool, seed } from './seed.js';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL is not set';
const FILE_KEY = Buffer.alloc(32, 1);
const KEY = Buffer.alloc(32, 5);
const day = (n) => new Date(Date.UTC(2026, 0, 1 + n, 3, 0, 0));
let folder;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'gota-offsite-test-'));
});
after(async () => {
  await rm(folder, { recursive: true, force: true });
});

// --- no database ---

test('the request signature matches the published AWS Signature V4 test vector (get-vanilla)', () => {
  const signed = sign({
    method: 'GET',
    url: 'https://example.amazonaws.com/',
    payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    accessKey: 'AKIDEXAMPLE',
    secretKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
    region: 'us-east-1',
    service: 'service',
    now: new Date('2015-08-30T12:36:00Z'),
  });
  assert.equal(
    signed.authorization,
    'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
  );
});

test('backup names carry their date, and only they are ever listed or pruned', () => {
  assert.equal(nameFor(new Date('2026-12-15T08:05:09Z')), 'gota-20261215T080509Z.gotabk');
  assert.equal(dateOf('gota-20261215T080509Z.gotabk').toISOString(), '2026-12-15T08:05:09.000Z');
  assert.equal(dateOf('notes.txt'), null);
  assert.deepEqual(expired(['notes.txt', 'gota-20200101T000000Z.gotabk'], day(500), 30), []);
});

test('pruning removes what is older than the limit but always keeps the newest three', () => {
  const names = [0, 1, 2, 3, 40, 41, 42].map((n) => nameFor(day(n)));
  // At day 50 with a 30-day limit: days 0-3 are old, days 40-42 are new.
  assert.deepEqual(expired(names, day(50), 30).sort(), [0, 1, 2, 3].map((n) => nameFor(day(n))).sort());
  // At day 400 everything is old, but the newest three stay.
  assert.deepEqual(expired(names, day(400), 30).sort(), [0, 1, 2, 3].map((n) => nameFor(day(n))).sort());
  assert.deepEqual(expired(names.slice(0, 3), day(400), 30), []);
});

test('the destination comes from the environment, or the error says what to set', () => {
  assert.throws(() => destinationFromEnv({}), /GOTA_BACKUP_S3_ENDPOINT.*GOTA_BACKUP_DIR/);
  assert.throws(() => destinationFromEnv({ GOTA_BACKUP_S3_ENDPOINT: 'https://s3.example' }), /BUCKET.*REGION.*ACCESS_KEY.*SECRET_KEY/);
  assert.match(destinationFromEnv({ GOTA_BACKUP_DIR: '/x' }).description, /folder/);
});

// A stand-in for an S3-compatible service: it checks the request is signed the way it should be
// and keeps objects in memory. Two keys per page, so paging is exercised.
async function fakeS3() {
  const objects = new Map();
  const seen = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const target = new URL(req.url, `http://${req.headers.host}`);
    const auth = req.headers.authorization ?? '';
    const expected = sign({
      method: req.method,
      url: target.href,
      headers: { 'x-amz-content-sha256': req.headers['x-amz-content-sha256'], ...(req.method === 'PUT' && { 'content-length': req.headers['content-length'], 'content-type': req.headers['content-type'] }) },
      payloadHash: req.headers['x-amz-content-sha256'],
      accessKey: 'KEY', secretKey: 'SECRET', region: 'eu-test', now: new Date(req.headers['x-amz-date'].replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z')),
    });
    if (auth !== expected.authorization) {
      res.writeHead(403);
      return res.end('<Error><Code>SignatureDoesNotMatch</Code><Message>secret text</Message></Error>');
    }
    const [, bucket, ...rest] = target.pathname.split('/');
    seen.push(`${req.method} ${target.pathname}${target.search}`);
    if (req.method === 'PUT') {
      objects.set(rest.join('/'), Buffer.concat(chunks));
      res.writeHead(200);
      return res.end();
    }
    if (req.method === 'DELETE') {
      objects.delete(rest.join('/'));
      res.writeHead(204);
      return res.end();
    }
    if (rest.length === 0) {
      const prefix = target.searchParams.get('prefix') ?? '';
      const keys = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = Number(target.searchParams.get('continuation-token') ?? 0);
      const page = keys.slice(from, from + 2);
      const more = from + 2 < keys.length;
      res.writeHead(200);
      return res.end(`<ListBucketResult>${page.map((k) => `<Contents><Key>${k}</Key><Size>${objects.get(k).length}</Size></Contents>`).join('')}<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${from + 2}</NextContinuationToken>` : ''}</ListBucketResult>`);
    }
    const body = objects.get(rest.join('/'));
    if (!body) {
      res.writeHead(404);
      return res.end('<Error><Code>NoSuchKey</Code></Error>');
    }
    res.writeHead(200);
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, objects, seen, endpoint: `http://127.0.0.1:${server.address().port}` };
}

test('the S3 destination puts, lists across pages, gets byte for byte and removes, inside its prefix', async () => {
  const fake = await fakeS3();
  try {
    const s3 = s3Destination({ endpoint: fake.endpoint, bucket: 'bucket', region: 'eu-test', accessKey: 'KEY', secretKey: 'SECRET', prefix: 'gota/' });
    const bytes = Buffer.from(Array.from({ length: 300_000 }, (_, i) => (i * 7) % 256));
    await writeFile(join(folder, 'in'), bytes);
    const names = [1, 2, 3, 4, 5].map((n) => nameFor(day(n)));
    for (const name of names) await s3.put(name, join(folder, 'in'));
    fake.objects.set('other/gota-20200101T000000Z.gotabk', Buffer.alloc(1));
    fake.objects.set('gota/readme.txt', Buffer.alloc(1));
    assert.deepEqual((await s3.list()).map((e) => e.name).sort(), names);
    assert.equal((await s3.list())[0].size, bytes.length);
    await s3.get(names[2], join(folder, 'out'));
    assert.deepEqual(await readFile(join(folder, 'out')), bytes);
    await s3.remove(names[0]);
    assert.equal((await s3.list()).length, 4);
    assert.ok(fake.seen.some((line) => line.includes('continuation-token')));
  } finally {
    fake.server.close();
    fake.server.closeAllConnections();
  }
});

test('a refused request says what the storage answered and nothing it sent back', async () => {
  const fake = await fakeS3();
  try {
    const s3 = s3Destination({ endpoint: fake.endpoint, bucket: 'bucket', region: 'eu-test', accessKey: 'KEY', secretKey: 'WRONG' });
    await assert.rejects(s3.list(), (error) => /403 SignatureDoesNotMatch/.test(error.message) && !/secret text/.test(error.message));
  } finally {
    fake.server.close();
    fake.server.closeAllConnections();
  }
});

// --- with a database: its own schema, never "public" ---

test('sending makes a verified copy, then prunes, and a failed send costs no older backup', { skip }, async () => {
  const source = await schemaPool(url, 'gota_offsite_test');
  try {
    await seed(source.pool, FILE_KEY);
    const where = folderDestination(join(folder, 'dest'));
    const sent = [];
    for (const n of [0, 1, 2, 3]) sent.push(await sendBackup({ pool: source.pool, key: KEY, destination: where, keepDays: 30, now: day(n) }));
    assert.deepEqual(sent.map((s) => s.removed), [[], [], [], []]);
    assert.equal((await where.list()).length, 4);
    // 45 days later, the four old ones are past the limit; the three newest stay (including this one).
    const late = await sendBackup({ pool: source.pool, key: KEY, destination: where, keepDays: 30, now: day(45) });
    assert.equal(late.removed.length, 2);
    assert.deepEqual((await where.list()).map((e) => e.name).sort(), [nameFor(day(2)), nameFor(day(3)), nameFor(day(45))]);

    // A storage that fails the upload: nothing is removed, the error says so, no temp file is left.
    const before = (await where.list()).length;
    const broken = { ...where, put: async () => { throw new Error('storage unreachable'); } };
    await assert.rejects(sendBackup({ pool: source.pool, key: KEY, destination: broken, keepDays: 0, now: day(99) }), /unreachable/);
    assert.equal((await where.list()).length, before);
    // A storage that lists the file with another size (a cut upload) is not trusted, and prunes nothing.
    const short = { ...where, list: async () => (await where.list()).map((e) => ({ ...e, size: e.size - 1 })) };
    await assert.rejects(sendBackup({ pool: source.pool, key: KEY, destination: short, keepDays: 0, now: day(100) }), /same size/);
    assert.equal((await where.list()).length, before + 1);
  } finally {
    await source.drop();
    await source.pool.end();
  }
});

test('status fails with no backup or a stale one, and the check restores the newest into a scratch schema', { skip }, async () => {
  const source = await schemaPool(url, 'gota_offsite_test2');
  try {
    await seed(source.pool, FILE_KEY);
    const where = folderDestination(join(folder, 'dest2'));
    await assert.rejects(status({ destination: where, now: day(0) }), /no backup/);
    await assert.rejects(checkNewest({ destination: where, databaseUrl: url, key: KEY, fileKey: FILE_KEY }), /no backup/);
    await sendBackup({ pool: source.pool, key: KEY, destination: where, now: day(10) });
    const fresh = await status({ destination: where, now: new Date(day(10).getTime() + 3600_000 * 5) });
    assert.equal(fresh.hours, 5);
    await assert.rejects(status({ destination: where, now: new Date(day(10).getTime() + 3600_000 * 40) }), /40 hours old/);

    // The check connects as the database does; here the source schema's own connection string is used.
    const plainUrl = url;
    const checked = await checkNewest({ destination: where, databaseUrl: plainUrl, key: KEY, fileKey: FILE_KEY });
    assert.equal(checked.counts.report_file, 1);
    assert.equal(checked.sealed['report files'], 1);
    const { rows } = await source.pool.query(`select nspname from pg_namespace where nspname like 'gota_restore_check_%'`);
    assert.deepEqual(rows, []);
    // A wrong file key is caught by the check, which is the point of running it.
    await assert.rejects(checkNewest({ destination: where, databaseUrl: plainUrl, key: KEY, fileKey: Buffer.alloc(32, 3) }));
  } finally {
    await source.drop();
    await source.pool.end();
  }
});
