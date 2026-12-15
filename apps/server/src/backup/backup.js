// Backup and restore as one pipeline: database -> JSON lines -> gzip -> encrypted frames -> file.
import { createReadStream, createWriteStream } from 'node:fs';
import { createGunzip, createGzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomBytes } from 'node:crypto';
import { createPool, migrate } from '../db.js';
import { verifyAll } from '../rekey.js';
import { dumpLines, restoreLines } from './dump.js';
import { decryptFrom, encryptTo } from './format.js';

/** Writes an encrypted backup of the database to `path`. */
export async function backupToFile(pool, key, path, { environment = 'production' } = {}) {
  await pipeline(Readable.from(dumpLines(pool, { environment })), createGzip(), encryptTo(key), createWriteStream(path, { mode: 0o600 }));
}

/** Parsed lines of a backup, from any readable of the encrypted bytes. Throws if it cannot be opened. */
export async function* readBackup(source, key) {
  // An error in the decryption has to reach the gunzip stream, or the loop below waits for ever.
  const decrypted = Readable.from(decryptFrom(key)(source));
  const gunzip = createGunzip();
  decrypted.on('error', (error) => gunzip.destroy(error));
  source.on?.('error', (error) => gunzip.destroy(error));
  decrypted.pipe(gunzip);
  let rest = '';
  for await (const chunk of gunzip) {
    rest += chunk.toString('utf8');
    let end;
    while ((end = rest.indexOf('\n')) >= 0) {
      const text = rest.slice(0, end);
      rest = rest.slice(end + 1);
      if (text) yield JSON.parse(text);
    }
  }
  if (rest) throw new Error('The backup ends in the middle of a line.');
}

/**
 * Restores a backup file into `pool`'s database, which must be empty. Applies the migrations first,
 * so the schema is whatever this version of Gota defines. Returns the row count of every table.
 */
export async function restoreFromFile(pool, key, path, { environment = 'production' } = {}) {
  await migrate(pool);
  const source = createReadStream(path);
  try {
    return await restoreLines(pool, readBackup(source, key), { environment });
  } finally {
    source.destroy();
  }
}

/**
 * Proves a backup file can be restored, without touching the real data: loads it into a scratch
 * schema of the same database, checks every row count against the file's own, opens every sealed
 * value with the file key, and drops the scratch schema. Returns the counts and what was opened.
 */
export async function verifyBackupFile(databaseUrl, backupKey, fileKey, path, { environment = 'production' } = {}) {
  const schema = `gota_restore_check_${randomBytes(4).toString('hex')}`;
  const admin = createPool(databaseUrl);
  let scratch;
  try {
    await admin.query(`create schema ${schema}`);
    const url = new URL(databaseUrl);
    url.searchParams.set('options', `-c search_path=${schema}`);
    scratch = createPool(url.toString());
    const counts = await restoreFromFile(scratch, backupKey, path, { environment });
    return { counts, sealed: await verifyAll(scratch, fileKey) };
  } finally {
    await scratch?.end();
    await admin.query(`drop schema if exists ${schema} cascade`);
    await admin.end();
  }
}
