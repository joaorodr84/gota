// Where backup files go besides the host: a folder (a mounted disk, or a laptop's backup drive) or
// any S3-compatible storage. Both give the same four calls, so the rest never knows which:
//   put(name, path)   list() -> [{ name, size }]   get(name, path)   remove(name)
// The S3 side signs requests itself (AWS Signature Version 4) instead of pulling in an SDK of many
// megabytes that would hold the storage password: this is one file, and a published test vector
// checks it (destination.test.js).
import { createHash, createHmac } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const NAME = /^gota-\d{8}T\d{6}Z\.gotabk$/;
export const isBackupName = (name) => NAME.test(name);
export const nameFor = (date) => `gota-${date.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z.gotabk`;
export const dateOf = (name) => {
  const m = /^gota-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.gotabk$/.exec(name);
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : null;
};

export function folderDestination(folder) {
  return {
    description: `folder ${folder}`,
    async put(name, path) {
      await mkdir(folder, { recursive: true });
      // Written under another name and renamed, so a half-copied file never looks like a backup.
      await copyFile(path, join(folder, `${name}.part`));
      await rename(join(folder, `${name}.part`), join(folder, name));
    },
    async list() {
      const names = (await readdir(folder).catch(() => [])).filter(isBackupName);
      return Promise.all(names.map(async (name) => ({ name, size: (await stat(join(folder, name))).size })));
    },
    get: (name, path) => copyFile(join(folder, name), path),
    remove: (name) => rm(join(folder, name), { force: true }),
  };
}

// ---- AWS Signature Version 4 ----

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const encode = (text) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Returns the headers to send: the ones given, plus x-amz-date and Authorization. */
export function sign({ method, url, headers = {}, payloadHash, accessKey, secretKey, region, service = 's3', now = new Date() }) {
  const target = new URL(url);
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const all = { host: target.host, 'x-amz-date': stamp, ...headers };
  const names = Object.keys(all).map((n) => n.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(all).map(([n, v]) => [n.toLowerCase(), String(v).trim()]));
  const path = target.pathname.split('/').map((part) => encode(decodeURIComponent(part))).join('/');
  const query = [...target.searchParams].map(([k, v]) => [encode(k), encode(v)]).sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`).join('&');
  const canonical = [method, path, query, names.map((n) => `${n}:${lower[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const scope = `${stamp.slice(0, 8)}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256Hex(canonical)].join('\n');
  const key = [stamp.slice(0, 8), region, service, 'aws4_request'].reduce((k, part) => hmac(k, part), `AWS4${secretKey}`);
  const signature = createHmac('sha256', key).update(toSign).digest('hex');
  return {
    ...all,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
  };
}

const EMPTY = sha256Hex('');
const UNSIGNED = 'UNSIGNED-PAYLOAD';

export function s3Destination({ endpoint, bucket, region, accessKey, secretKey, prefix = '' }) {
  const base = endpoint.replace(/\/+$/, '');
  const keyOf = (name) => `${prefix}${name}`;
  const urlFor = (key, query = '') => `${base}/${bucket}/${key.split('/').map(encode).join('/')}${query}`;

  function request(method, url, { headers = {}, payloadHash = EMPTY, body, sink } = {}) {
    const signed = sign({ method, url, headers: { 'x-amz-content-sha256': payloadHash, ...headers }, payloadHash, accessKey, secretKey, region });
    const transport = url.startsWith('https:') ? https : http;
    return new Promise((resolve, reject) => {
      const req = transport.request(url, { method, headers: signed }, async (res) => {
        try {
          if (res.statusCode >= 200 && res.statusCode < 300 && sink) {
            await pipeline(res, sink);
            return resolve({ status: res.statusCode });
          }
          const chunks = [];
          for await (const chunk of res) chunks.push(chunk);
          const text = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode >= 300) {
            // The provider's error code, never the body: it can echo the request.
            const code = /<Code>([^<]*)<\/Code>/.exec(text)?.[1] ?? '';
            return reject(new Error(`The backup storage answered ${res.statusCode} ${code}`.trim()));
          }
          resolve({ status: res.statusCode, text });
        } catch (error) {
          reject(error);
        }
      });
      req.on('error', reject);
      if (body) pipeline(body, req).catch(reject);
      else req.end();
    });
  }

  return {
    description: `${base}/${bucket}/${prefix}`,
    async put(name, path) {
      const { size } = await stat(path);
      // Unsigned payload: the file is not read twice. Over HTTPS the transport protects it, and the
      // file is encrypted and authenticated by its own frames anyway.
      await request('PUT', urlFor(keyOf(name)), {
        headers: { 'content-length': size, 'content-type': 'application/octet-stream' },
        payloadHash: UNSIGNED,
        body: createReadStream(path),
      });
    },
    async list() {
      const found = [];
      let token = '';
      do {
        const query = `?list-type=2&prefix=${encode(prefix)}${token ? `&continuation-token=${encode(token)}` : ''}`;
        const { text } = await request('GET', `${base}/${bucket}${query}`);
        for (const block of text.match(/<Contents>[\s\S]*?<\/Contents>/g) ?? []) {
          const key = /<Key>([^<]*)<\/Key>/.exec(block)?.[1] ?? '';
          const name = key.slice(prefix.length);
          if (key.startsWith(prefix) && isBackupName(name)) found.push({ name, size: Number(/<Size>(\d+)<\/Size>/.exec(block)?.[1]) });
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(text) ? /<NextContinuationToken>([^<]*)</.exec(text)?.[1] ?? '' : '';
      } while (token);
      return found;
    },
    get: (name, path) => request('GET', urlFor(keyOf(name)), { sink: createWriteStream(path, { mode: 0o600 }) }).then(() => {}),
    remove: (name) => request('DELETE', urlFor(keyOf(name))).then(() => {}),
  };
}

/** The destination the environment asks for, or an error saying what to set. */
export function destinationFromEnv(env = process.env) {
  if (env.GOTA_BACKUP_S3_ENDPOINT) {
    const missing = ['BUCKET', 'REGION', 'ACCESS_KEY', 'SECRET_KEY'].filter((n) => !env[`GOTA_BACKUP_S3_${n}`]);
    if (missing.length) throw new Error(`Missing ${missing.map((n) => `GOTA_BACKUP_S3_${n}`).join(', ')}.`);
    return s3Destination({
      endpoint: env.GOTA_BACKUP_S3_ENDPOINT,
      bucket: env.GOTA_BACKUP_S3_BUCKET,
      region: env.GOTA_BACKUP_S3_REGION,
      accessKey: env.GOTA_BACKUP_S3_ACCESS_KEY,
      secretKey: env.GOTA_BACKUP_S3_SECRET_KEY,
      prefix: env.GOTA_BACKUP_S3_PREFIX ? `${env.GOTA_BACKUP_S3_PREFIX.replace(/^\/+|\/+$/g, '')}/` : '',
    });
  }
  if (env.GOTA_BACKUP_DIR) return folderDestination(env.GOTA_BACKUP_DIR);
  throw new Error('No place to send backups to: set GOTA_BACKUP_S3_ENDPOINT (with its BUCKET, REGION, ACCESS_KEY and SECRET_KEY) or GOTA_BACKUP_DIR.');
}
