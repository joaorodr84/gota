// Reading and writing the sealed medication records. Every function takes the user and person
// already checked: see ownPerson.
import { context, open, openJson, seal, sealJson } from './sealed.js';

const TABLES = ['medicine', 'prescription', 'visit'];

export function medicationStore(key, user, person) {
  const about = (kind) => context(user.id, person.id, kind);
  const table = (kind) => {
    // The name goes into the SQL, so only these three may.
    if (!TABLES.includes(kind)) throw new Error(`unknown table ${kind}`);
    return kind;
  };

  return {
    async list(db, kind) {
      const extra = kind === 'prescription' ? ', file is not null as "hasFile"' : '';
      const { rows } = await db.query(`select id, sealed${extra} from ${table(kind)} where person_id = $1 order by id`, [person.id]);
      return rows.map(({ id, sealed, ...flags }) => ({ id, ...openJson(key, sealed, about(kind)), ...flags }));
    },
    async insert(db, kind, data) {
      const { rows } = await db.query(`insert into ${table(kind)} (person_id, sealed) values ($1, $2) returning id`, [
        person.id,
        sealJson(key, data, about(kind)),
      ]);
      return rows[0].id;
    },
    async update(db, kind, id, data) {
      await db.query(`update ${table(kind)} set sealed = $1 where id = $2 and person_id = $3`, [
        sealJson(key, data, about(kind)),
        id,
        person.id,
      ]);
    },
    async remove(db, kind, id) {
      await db.query(`delete from ${table(kind)} where id = $1 and person_id = $2`, [id, person.id]);
    },
    async setFile(db, id, file) {
      await db.query('update prescription set file = $1 where id = $2 and person_id = $3', [
        seal(key, file, about('guide')),
        id,
        person.id,
      ]);
    },
  };
}

/**
 * Hands every medicine, prescription (with its guide PDF) and visit of one person to another.
 * Rows keep their ids, so the links between them (an item's medicine, a visit line's prescription)
 * stay true; only the owner changes. A sealed value is bound to its person (see sealed.js), so each
 * one is opened as the old person's and sealed again as the new one's. Run it inside a transaction
 * with both people locked: any error rolls the whole move back rather than leave a part behind.
 */
export async function moveMedication(db, key, user, from, to) {
  const moved = {};
  for (const kind of TABLES) {
    const withFile = kind === 'prescription';
    const { rows } = await db.query(
      `select id, sealed${withFile ? ', file' : ''} from ${kind} where person_id = $1 order by id`,
      [from.id],
    );
    for (const row of rows) {
      const data = openJson(key, row.sealed, context(user.id, from.id, kind));
      const values = [to.id, sealJson(key, data, context(user.id, to.id, kind)), row.id];
      if (withFile) {
        values.push(row.file ? seal(key, open(key, row.file, context(user.id, from.id, 'guide')), context(user.id, to.id, 'guide')) : null);
      }
      await db.query(`update ${kind} set person_id = $1, sealed = $2${withFile ? ', file = $4' : ''} where id = $3`, values);
    }
    moved[kind] = rows.length;
  }
  return moved;
}
