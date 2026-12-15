// Reading and writing the sealed medication records. Every function takes the user and person
// already checked: see ownPerson.
import { context, openJson, seal, sealJson } from './sealed.js';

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
