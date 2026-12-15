-- When a scheduled job last ran, so a run that did not happen can be seen (GOTA-82). Only the job's
-- name, times and an error code: no addresses, names or counts.
create table job_run (
  job text primary key,
  last_ok timestamptz,
  last_error text,
  last_error_at timestamptz
);
