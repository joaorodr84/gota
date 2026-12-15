// npm run seed:staging   puts invented people, reports and medication in an EMPTY staging database
// Refuses anywhere that is not staging, and any database that already has users. The two accounts
// it makes need the password in GOTA_STAGING_PASSWORD (14 characters or more, not a real one) and a
// code from an authenticator app: their secrets and recovery codes are printed once.
import { loadConfig } from '../src/config.js';
import { createPool, migrate } from '../src/db.js';
import { claimInstance } from '../src/environment.js';
import { MIN_PASSWORD } from '../src/routes/auth.js';
import { seedStaging } from '../src/staging-seed.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  const password = process.env.GOTA_STAGING_PASSWORD ?? '';
  if (password.length < MIN_PASSWORD) throw new Error(`Set GOTA_STAGING_PASSWORD to an invented password of ${MIN_PASSWORD} characters or more.`);
  if (config.environment !== 'staging') throw new Error(`This only runs in staging, and this is ${config.environment}.`);
  await claimInstance(pool, config.environment);
  await migrate(pool);
  const made = await seedStaging({ pool, fileKey: config.fileKey, environment: config.environment, password });
  for (const [name, factor] of Object.entries(made)) {
    console.log(`\n${name}\n  secret:   ${factor.secret}\n  link:     ${factor.uri}\n  recovery: ${factor.codes.join(' ')}`);
  }
  console.log('\nSeeded with invented data only. Sign in with the password you set and a code.');
} catch (error) {
  console.error(`Nothing was seeded. ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
