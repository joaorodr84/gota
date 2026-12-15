-- Medication data is sealed (AES-256-GCM, see src/sealed.js): a list of medicines can reveal a
-- diagnosis. Only ids are left in the clear, so a dump shows how many records a person has and
-- nothing about them. See docs/storage-and-security.md.
create table person_private (
  person_id bigint primary key references person on delete cascade,
  sealed bytea not null
);

create table medicine (
  id bigint generated always as identity primary key,
  person_id bigint not null references person on delete cascade,
  sealed bytea not null
);
create index on medicine (person_id);

create table prescription (
  id bigint generated always as identity primary key,
  person_id bigint not null references person on delete cascade,
  sealed bytea not null,
  -- The guide's PDF, sealed the same way: it prints the pharmacy codes. Null when typed in.
  file bytea
);
create index on prescription (person_id);

create table visit (
  id bigint generated always as identity primary key,
  person_id bigint not null references person on delete cascade,
  sealed bytea not null
);
create index on visit (person_id);
