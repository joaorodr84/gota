-- Two-factor sign-in (GOTA-74). The secret is sealed with GOTA_FILE_KEY like the other private
-- columns. totp_last_step is the last 30-second step accepted, so a code seen once cannot be
-- used again. Recovery codes are stored as hashes and deleted when used.
alter table app_user add column totp_secret bytea;
alter table app_user add column totp_last_step bigint not null default 0;

create table recovery_code (
  user_id bigint not null references app_user (id) on delete cascade,
  code_hash bytea not null,
  primary key (user_id, code_hash)
);
