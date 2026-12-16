// Fills an empty staging database with invented people, reports and medication, by sending the
// same requests a browser would to the app's own routes, so what staging holds went through the
// code that is about to be released. Nothing here is real: every name, number and value is made up.
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { hashPassword, newToken, sha256 } from './crypto.js';
import { affideaPdf } from './invented.js';
import { enrolTotp } from './totp-store.js';

export const STAGING_USERS = ['staging-ana', 'staging-rui'];

// Three reports a half year apart, so the charts have a line and the comparison has two to compare.
const REPORTS = [
  { date: '10/01/2029', glucose: '88', alt: '28' },
  { date: '10/07/2029', glucose: '97', alt: '41' },
  { date: '10/01/2030', glucose: '112', alt: '55' },
];

export async function seedStaging({ pool, fileKey, environment, password, access }) {
  // Two locks on the same door: the setting, and the database's own record of what it is.
  if (environment !== 'staging') throw new Error(`This only runs in staging, and this is ${environment}.`);
  const { rows: marked } = await pool.query(`select environment from instance`).catch(() => ({ rows: [] }));
  if (marked[0]?.environment !== 'staging') throw new Error('This database is not marked as staging.');
  const { rows: used } = await pool.query('select count(*)::int as n from app_user');
  if (used[0].n > 0) throw new Error('The database already has users. Seeding is for an empty staging database.');

  const hash = await hashPassword(password);
  const accounts = {};
  for (const name of STAGING_USERS) {
    const { rows } = await pool.query('insert into app_user (username, password_hash) values ($1, $2) returning id', [name, hash]);
    // First, because setting up two-factor signs the user out everywhere, a new session included.
    const twoFactor = await enrolTotp(pool, fileKey, name);
    const token = newToken();
    await pool.query(`insert into session values ($1, $2, now() + interval '1 hour')`, [sha256(token), rows[0].id]);
    accounts[name] = { id: rows[0].id, token, twoFactor };
  }

  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${server.address().port}`;
  server.on('request', await createApp({ pool, fileKey, allowedHosts: [host], environment, log() {}, access }));
  const send = async (account, method, path, body, headers = {}) => {
    const json = body && !Buffer.isBuffer(body);
    const response = await fetch(`http://${host}${path}`, {
      method,
      headers: {
        'x-gota': '1', cookie: `gota_session=${accounts[account].token}`,
        ...(body && { 'content-type': json ? 'application/json' : 'application/pdf' }), ...headers,
      },
      body: json ? JSON.stringify(body) : body,
    });
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}`);
    return response.json().catch(() => null);
  };

  try {
    const person = await send('staging-ana', 'POST', '/api/people', { name: 'Pessoa Exemplo' });
    for (const report of REPORTS) {
      await send('staging-ana', 'POST', `/api/people/${person.id}/reports`, affideaPdf(report), {
        'x-file-name': encodeURIComponent(`exemplo ${report.date.slice(6)}.pdf`),
      });
    }
    await send('staging-ana', 'POST', `/api/people/${person.id}/medicines`, {
      name: 'Exemplamina', strength: '20 mg', unitsPerPackage: 28, unitsAtHome: 10,
      schedule: { kind: 'daily', breakfast: 1, dinner: 0.5 },
    });
    await send('staging-ana', 'POST', `/api/people/${person.id}/prescriptions`, {
      issuedOn: '2030-01-01', doctor: 'Dr. Exemplo',
      items: [{ description: 'Exemplamina 20 mg', packages: 3, collectedBefore: 1, validUntil: '2031-01-01' }],
    });
    const other = await send('staging-rui', 'POST', '/api/people', { name: 'Pessoa de Teste' });
    await send('staging-rui', 'POST', `/api/people/${other.id}/reports`, affideaPdf({ date: '05/03/2030', glucose: '91', alt: '33' }));
  } finally {
    server.close();
    server.closeAllConnections();
    // The sessions were only for seeding: the accounts sign in with a password and a code.
    await pool.query('delete from session');
  }
  return Object.fromEntries(STAGING_USERS.map((name) => [name, accounts[name].twoFactor]));
}
