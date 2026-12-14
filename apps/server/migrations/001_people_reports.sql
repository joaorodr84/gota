create table app_user (
  id bigint generated always as identity primary key,
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- The token itself is never stored, so a copy of the database cannot be used to sign in.
create table session (
  token_hash bytea primary key,
  user_id bigint not null references app_user on delete cascade,
  expires_at timestamptz not null
);

create table person (
  id bigint generated always as identity primary key,
  user_id bigint not null references app_user on delete cascade,
  name text not null,
  birth_date date,
  beneficiary_number text,
  reference_choice jsonb not null default '{"default":"report","tests":{}}',
  created_at timestamptz not null default now()
);
create index on person (user_id);

create table report (
  id bigint generated always as identity primary key,
  person_id bigint not null references person on delete cascade,
  lab text not null,
  collected_on date not null,
  report_number text,
  requested_by text,
  notes jsonb not null,
  warnings jsonb not null,
  file_name text not null,
  file_sha256 text not null,
  parser_version text not null,
  created_at timestamptz not null default now(),
  unique (person_id, file_sha256)
);

create table report_file (
  report_id bigint primary key references report on delete cascade,
  iv bytea not null,
  tag bytea not null,
  content bytea not null
);

create table result (
  id bigint generated always as identity primary key,
  report_id bigint not null references report on delete cascade,
  position integer not null,
  test_id text not null,
  specimen text not null,
  value_number double precision,
  value_text text,
  comparator text,
  unit text,
  ref_low double precision,
  ref_high double precision,
  printed_value text not null,
  printed_unit text,
  alternate jsonb
);
create index on result (report_id);

-- Each lab's limits, kept apart from the reports so deleting a report keeps them.
-- One row per distinct range; the dates say when the lab printed it.
create table reference_range (
  id bigint generated always as identity primary key,
  user_id bigint not null references app_user on delete cascade,
  lab text not null,
  test_id text not null,
  low double precision,
  high double precision,
  unit text,
  first_seen date not null,
  last_seen date not null,
  unique nulls not distinct (user_id, lab, test_id, low, high, unit)
);
