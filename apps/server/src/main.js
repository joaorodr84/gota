import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, migrate } from './db.js';
import { claimInstance } from './environment.js';
import { sealPeople } from './person-store.js';
import { arm } from './job-runs.js';
import { JOB } from './alerts-job.js';
import { applyServerLimits, LIMITS } from './limits.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
await claimInstance(pool, config.environment);
await migrate(pool);
// Moves any name, birth date and beneficiary number still in plain columns into their sealed value (GOTA-97).
const sealed = await sealPeople(pool, config.fileKey);
if (sealed > 0) console.log(`Sealed the identity of ${sealed} ${sealed === 1 ? 'person' : 'people'}.`);
// If alert mail is expected, starting counts as its first heartbeat, so a schedule that never runs shows.
if (config.alertTo) await arm(pool, JOB);
const server = createServer({ maxHeaderSize: LIMITS.headerBytes }, await createApp({ ...config, pool, alertsExpected: Boolean(config.alertTo) }));
applyServerLimits(server);
server.listen(config.port, config.host, () => console.log(`Gota is running at http://localhost:${config.port}`));
