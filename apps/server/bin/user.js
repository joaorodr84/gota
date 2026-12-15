// npm run user -- add <name>        creates a user
// npm run user -- password <name>   sets a new password
// npm run user -- totp <name>       sets up two-factor sign-in and prints the secret and recovery codes once
// The password is asked for, or read from GOTA_PASSWORD.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { loadConfig } from '../src/config.js';
import { hashPassword } from '../src/crypto.js';
import { createPool, migrate } from '../src/db.js';
import { enrolTotp } from '../src/totp-store.js';
import { MIN_PASSWORD } from '../src/routes/auth.js';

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

const [command, rawName] = process.argv.slice(2);
const name = rawName?.trim().toLowerCase();
if (!['add', 'password', 'totp'].includes(command) || !name) {
  console.error('Usage: npm run user -- add|password|totp <name>');
  process.exit(2);
}

if (command === 'totp') {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  await migrate(pool);
  const result = await enrolTotp(pool, config.fileKey, name);
  await pool.end();
  if (!result) {
    console.error('No such user.');
    process.exit(1);
  }
  console.log(`Two-factor sign-in is set up for ${name}. This is shown once and not kept anywhere readable.

Secret (type it into an authenticator app, or open the link as a QR code):
  ${result.secret}
  ${result.uri}

Recovery codes, one use each. Give them to the person on paper, not in a message:
${result.codes.map((code) => `  ${code}`).join('\n')}

Any earlier secret and codes no longer work, and ${name} was signed out everywhere.`);
  process.exit(0);
}
const password = process.env.GOTA_PASSWORD ?? (await ask(`Password for ${name}: `));
if (password.length < MIN_PASSWORD) {
  console.error(`The password needs at least ${MIN_PASSWORD} characters.`);
  process.exit(1);
}

const pool = createPool(loadConfig().databaseUrl);
await migrate(pool);
const hash = await hashPassword(password);
const { rowCount } =
  command === 'add'
    ? await pool.query('insert into app_user (username, password_hash) values ($1, $2) on conflict do nothing', [name, hash])
    : await pool.query('update app_user set password_hash = $2 where username = $1', [name, hash]);
if (command === 'password') {
  await pool.query('delete from session where user_id = (select id from app_user where username = $1)', [name]);
}
await pool.end();
console.log(rowCount ? 'Done.' : command === 'add' ? 'That user already exists.' : 'No such user.');
process.exitCode = rowCount ? 0 : 1;
