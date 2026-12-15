import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool, migrate } from './db.js';
import { claimInstance } from './environment.js';
import { applyServerLimits, LIMITS } from './limits.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
await claimInstance(pool, config.environment);
await migrate(pool);
const server = createServer({ maxHeaderSize: LIMITS.headerBytes }, await createApp({ ...config, pool }));
applyServerLimits(server);
server.listen(config.port, config.host, () => console.log(`Gota is running at http://localhost:${config.port}`));
