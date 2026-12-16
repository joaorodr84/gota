-- A person's name, date of birth and health service beneficiary number are sealed like the
-- medication data (GOTA-97): one AES-256-GCM value per person holding all three, so a copied
-- database shows who the rows are about no more than it shows what they hold. See
-- docs/storage-and-security.md.
--
-- This only ADDS and loosens: the plain columns stay, name may now be empty, and a release that
-- needs rolling back still runs on this database (docs/deploy.md). The values are moved into
-- `sealed` when the server starts, by src/person-store.js (sealPeople), because sealing needs the
-- key and a migration is plain SQL. After that the plain columns hold null and are dropped in a
-- later release, once nothing could read them.
alter table person add column sealed bytea;
alter table person alter column name drop not null;
