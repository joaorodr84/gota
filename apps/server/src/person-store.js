// Who a person is: name, date of birth and beneficiary number, sealed in `person.sealed` (GOTA-97).
//
// Sealed together, as one JSON value tied to the user and the person (context user:person:identity),
// because they are always read together and a row copied to another person will not open.
//
// A row that is not sealed yet (made before migration 009, or inserted by a test) is read from its
// plain columns, so nothing breaks between the migration and sealPeople; every write seals, and
// empties the plain columns.
//
// Names can no longer be sorted by the database, so they are sorted here, with the collation of
// Portuguese. Matching a report to a person is done on the opened values for the same reason.
import { transaction } from './db.js';
import { context, openJson, sealJson } from './sealed.js';

const COLLATOR = new Intl.Collator('pt', { sensitivity: 'base', numeric: true });
const COLUMNS = 'id, user_id, name, birth_date, beneficiary_number, sealed, reference_choice';

const about = (userId, personId) => context(userId, personId, 'identity');

/** The person as the app uses it. `row` has the COLUMNS above. */
export function openPerson(key, row) {
  const identity = row.sealed
    ? openJson(key, row.sealed, about(row.user_id, row.id))
    : { name: row.name ?? '', birthDate: row.birth_date ?? null, beneficiaryNumber: row.beneficiary_number ?? null };
  return { id: row.id, ...identity, referenceChoice: row.reference_choice };
}

export async function getPerson(db, key, userId, id) {
  const { rows } = await db.query(`select ${COLUMNS} from person where id = $1 and user_id = $2`, [Number(id), userId]);
  return rows[0] ? openPerson(key, rows[0]) : null;
}

/** All of a user's people, by name and then id. */
export async function listPeople(db, key, userId) {
  const { rows } = await db.query(`select ${COLUMNS} from person where user_id = $1`, [userId]);
  return rows.map((row) => openPerson(key, row)).sort((a, b) => COLLATOR.compare(a.name, b.name) || a.id - b.id);
}

const identityOf = ({ name, birthDate, beneficiaryNumber }) => ({ name, birthDate: birthDate ?? null, beneficiaryNumber: beneficiaryNumber ?? null });

export async function createPerson(db, key, userId, identity) {
  // The id is part of what the value is tied to, so it is made first and sealed straight after.
  const { rows } = await db.query('insert into person (user_id) values ($1) returning id', [userId]);
  await db.query('update person set sealed = $1 where id = $2', [sealJson(key, identityOf(identity), about(userId, rows[0].id)), rows[0].id]);
  return rows[0].id;
}

export async function updatePerson(db, key, userId, id, identity, referenceChoice) {
  await db.query(
    'update person set sealed = $1, name = null, birth_date = null, beneficiary_number = null, reference_choice = $2 where id = $3',
    [sealJson(key, identityOf(identity), about(userId, id)), referenceChoice, id],
  );
}

/**
 * Seals every person that is still plain, and empties the plain columns, in one transaction.
 * Safe to run at every start: it does nothing when there is nothing left. Returns how many it sealed.
 */
export function sealPeople(pool, key) {
  return transaction(pool, async (db) => {
    const { rows } = await db.query(`select ${COLUMNS} from person where sealed is null order by id for update`);
    for (const row of rows) {
      const identity = { name: row.name ?? '', birthDate: row.birth_date ?? null, beneficiaryNumber: row.beneficiary_number ?? null };
      await db.query(
        'update person set sealed = $1, name = null, birth_date = null, beneficiary_number = null where id = $2',
        [sealJson(key, identity, about(row.user_id, row.id)), row.id],
      );
    }
    // Read back under the key before the plain values are gone for good: a failure rolls all of it back.
    for (const row of (await db.query(`select ${COLUMNS} from person where id = any($1)`, [rows.map((r) => r.id)])).rows) {
      openPerson(key, row);
    }
    return rows.length;
  });
}
