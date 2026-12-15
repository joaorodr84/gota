// The lock on wrong passwords, kept in Postgres. Used by sign-in and by every place that asks for
// the password again (changing it, deleting the account), so a stolen session cannot be used to
// guess the password at the pace the lock would have refused at the sign-in form (GOTA-87).
//
// One name is locked after 5 wrong passwords. One address gets 20, more than a household sharing a
// connection will make by mistake and fewer than a script guessing across many names would need.
// Kept in the database: in memory, a restart would clear it, and on a host anyone can make the
// server restart by crashing it. The name is cut short so a stranger cannot fill the table with
// long made-up names; rows past their lock are removed as failures come in.
export const MAX_FAILURES = 5;
export const MAX_ADDRESS_FAILURES = 20;
export const LOCK_MINUTES = 15;

export const userKey = (name) => `user:${String(name).trim().toLowerCase().slice(0, 100)}`;

export async function lockedFor(pool, user, address) {
  const { rows } = await pool.query(
    'select key, failures from login_failure where key = any($1) and lock_until > now()',
    [[user, address]],
  );
  return rows.some((row) => row.failures >= (row.key === user ? MAX_FAILURES : MAX_ADDRESS_FAILURES));
}

export async function recordFailure(pool, keys) {
  await pool.query('delete from login_failure where lock_until <= now()');
  for (const key of keys) {
    await pool.query(
      `insert into login_failure (key, failures, lock_until) values ($1, 1, now() + make_interval(mins => $2))
       on conflict (key) do update set
         failures = case when login_failure.lock_until > now() then login_failure.failures + 1 else 1 end,
         lock_until = now() + make_interval(mins => $2)`,
      [key, LOCK_MINUTES],
    );
  }
}
