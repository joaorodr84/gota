-- How early to be told, and the pharmacy's limit on one visit. The limit is law and can change,
-- so it is a setting: two months of treatment as of 15 December 2026 (docs/medication.md).
alter table app_user add column warn_days integer not null default 14 check (warn_days between 0 and 90);
alter table app_user add column max_months integer not null default 2 check (max_months between 1 and 12);
