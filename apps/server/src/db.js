import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// Dates stay as "YYYY-MM-DD": turning them into Date objects shifts them by time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

export const createPool = (connectionString) => new pg.Pool({ connectionString, max: 5 });

export async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

const MIGRATIONS = new URL('../migrations/', import.meta.url);

/** Applies the SQL files not applied yet, in name order. Never edit an applied one. */
export async function migrate(pool) {
  await transaction(pool, async (db) => {
    // Two processes starting at once must not apply the same file twice.
    await db.query('select pg_advisory_xact_lock(7466874)');
    await db.query('create table if not exists schema_migration (name text primary key)');
    const done = new Set((await db.query('select name from schema_migration')).rows.map((r) => r.name));
    for (const name of (await readdir(MIGRATIONS)).sort()) {
      if (done.has(name)) continue;
      await db.query(await readFile(new URL(name, MIGRATIONS), 'utf8'));
      await db.query('insert into schema_migration values ($1)', [name]);
    }
  });
}
