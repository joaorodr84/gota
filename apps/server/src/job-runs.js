// A heartbeat for scheduled jobs. A job that runs from cron on a host fails silently in two ways: it
// errors, or it stops being run at all. Recording the last success makes both show as one thing: a
// last success that is too old.

/** Hours without a success after which the alert mail is called late: a day's run, plus 12 hours. */
export const LATE_AFTER_HOURS = 36;

export async function recordRun(pool, job, error = null) {
  if (error) {
    await pool.query(
      `insert into job_run (job, last_error, last_error_at) values ($1, $2, now())
       on conflict (job) do update set last_error = excluded.last_error, last_error_at = now()`,
      [job, String(error).slice(0, 80)],
    );
  } else {
    await pool.query(
      `insert into job_run (job, last_ok) values ($1, now())
       on conflict (job) do update set last_ok = now(), last_error = null, last_error_at = null`,
      [job],
    );
  }
}

/** Starting the server counts as a first heartbeat, so a job that never runs at all becomes late too. */
export const arm = (pool, job) =>
  pool.query('insert into job_run (job, last_ok) values ($1, now()) on conflict do nothing', [job]);

/** { hours, late, error } for one job. `hours` is since the last success. */
export async function jobStatus(pool, job) {
  const { rows } = await pool.query(
    `select extract(epoch from now() - last_ok) / 3600 as hours, last_error as error from job_run where job = $1`,
    [job],
  );
  if (!rows[0]) return { hours: null, late: false, error: null };
  const hours = rows[0].hours === null ? null : Math.floor(Number(rows[0].hours));
  return { hours, late: hours === null || hours >= LATE_AFTER_HOURS, error: rows[0].error };
}
