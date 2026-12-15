-- The sign-in lock, kept here so a restart does not clear it (GOTA-73). One row per thing being
-- counted: "user:<name>" and "ip:<address>". A row whose lock_until has passed counts as nothing.
create table login_failure (
  key text primary key,
  failures integer not null,
  lock_until timestamptz not null
);
