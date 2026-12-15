// Which deployment this is. Three, and only these: a typo must not make a fourth that matches nothing.

export const ENVIRONMENTS = ['development', 'staging', 'production'];

export function environmentFrom(env = process.env) {
  const name = env.GOTA_ENVIRONMENT ?? 'production';
  if (!ENVIRONMENTS.includes(name)) throw new Error(`GOTA_ENVIRONMENT must be one of ${ENVIRONMENTS.join(', ')}.`);
  return name;
}

/**
 * Ties a database to one environment, the first time a server meets it. After that a server of
 * another environment refuses to start on it: a production server pointed at the staging database,
 * or staging's at production's, stops here instead of mixing real and invented data.
 */
export async function claimInstance(pool, environment) {
  await pool.query(`create table if not exists instance (
    only_row boolean primary key default true check (only_row),
    environment text not null)`);
  await pool.query('insert into instance (environment) values ($1) on conflict do nothing', [environment]);
  const { rows } = await pool.query('select environment from instance');
  if (rows[0].environment !== environment) {
    throw new Error(`This database belongs to ${rows[0].environment}, and this server is ${environment}. Nothing was changed.`);
  }
}

