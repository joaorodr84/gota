// npm run rekey -- --check   opens every sealed value with GOTA_FILE_KEY and reports; changes nothing
// npm run rekey              re-seals everything under a new key, all or nothing
//
// The new key comes from GOTA_NEW_FILE_KEY or is asked for with nothing shown, never from an
// argument (those stay in the shell history). Write the new key in the password manager and on the
// offline copy BEFORE running this: once it has run, the old key no longer opens the database.
// Stop the server first, then put the new key where GOTA_FILE_KEY is kept and start it again.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { loadConfig } from '../src/config.js';
import { createPool, migrate } from '../src/db.js';
import { rekey, verifyAll } from '../src/rekey.js';

function ask(question) {
  process.stdout.write(question);
  const hidden = new Writable({ write: (chunk, encoding, done) => done() });
  const reader = createInterface({ input: process.stdin, output: hidden, terminal: true });
  return new Promise((resolve) =>
    reader.question('', (answer) => {
      reader.close();
      process.stdout.write('\n');
      resolve(answer);
    }),
  );
}

const show = (counts) => {
  const rows = Object.entries(counts);
  if (rows.length === 0) console.log('  (nothing sealed yet)');
  for (const [label, n] of rows) console.log(`  ${n} ${label}`);
};

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  await migrate(pool);
  if (process.argv.includes('--check')) {
    show(await verifyAll(pool, config.fileKey));
    console.log('Every sealed value opens with GOTA_FILE_KEY.');
  } else {
    const text = (process.env.GOTA_NEW_FILE_KEY ?? (await ask('New key (64 hex characters, already saved elsewhere): '))).trim();
    if (!/^[0-9a-f]{64}$/i.test(text)) throw new Error('The new key must be 64 hex characters.');
    show(await rekey(pool, config.fileKey, Buffer.from(text, 'hex')));
    console.log(`Done: all of the above is sealed under the new key and was read back with it.
Next: stop the server, put the new key where GOTA_FILE_KEY is kept, start it again, and run
"npm run rekey -- --check". Keep the OLD key for as long as you keep a backup made before today.`);
  }
} catch (error) {
  // The message names the kind of failure, never a value.
  console.error(`Nothing was changed. ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
