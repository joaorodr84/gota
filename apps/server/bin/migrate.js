// node apps/server/bin/migrate.js   applies the migrations that have not been applied, then exits
// The deploy runs this with the NEW image before the new server starts, so a migration that fails
// stops the deploy while the old version is still running. The server also migrates when it starts,
// which is a no-op after this ran. Applied files are never edited (apps/server/src/db.js).
import { loadConfig } from '../src/config.js';
import { createPool, migrate } from '../src/db.js';
import { claimInstance } from '../src/environment.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  await claimInstance(pool, config.environment);
  const before = await pool.query('select name from schema_migration').then((r) => new Set(r.rows.map((x) => x.name)), () => new Set());
  await migrate(pool);
  const after = (await pool.query('select name from schema_migration order by name')).rows.map((r) => r.name);
  const added = after.filter((name) => !before.has(name));
  console.log(added.length ? `Applied: ${added.join(', ')}` : 'Nothing to apply: the database is up to date.');
} catch (error) {
  console.error(`The migrations failed and nothing was applied. ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
