-- The person the app opens on. Deleting that person clears it, and the app opens on the first
-- by name again.
alter table app_user add column default_person_id bigint references person on delete set null;
