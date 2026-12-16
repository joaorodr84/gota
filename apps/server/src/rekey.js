// Re-seals everything GOTA_FILE_KEY protects under a new key, in one transaction, and checks it
// before committing. Losing the key loses the data (docs/hosting-plan.md), so this is the one
// place that must not leave a half-changed database: any row that does not open under the old key,
// or does not open again under the new one, stops the run and nothing is changed.
//
// Everything sealed, as listed by the schema (a new sealed column must be added here, and
// rekey.test.js fails if one is forgotten, because it counts the columns of type bytea):
//   report_file                  the PDF of each report          context user:hash
//   person.sealed                the name, birth date and beneficiary number   context user:person:identity
//   person_private.sealed        the health service number       context user:person:person
//   medicine/prescription/visit  .sealed                         context user:person:<table>
//   prescription.file            the guide's PDF                 context user:person:guide
//   app_user.totp_secret         the second-factor secret        context user:0:totp
import { decrypt, encrypt } from './crypto.js';
import { transaction } from './db.js';
import { context, open, seal } from './sealed.js';

const LOCKED = ['app_user', 'person', 'report', 'report_file', 'person_private', 'medicine', 'prescription', 'visit'];

/** Every sealed value, as { label, read(key), write(db, key, plain) }. */
async function records(db) {
  const found = [];

  const files = await db.query(
    `select f.report_id as id, f.iv, f.tag, f.content, r.file_sha256 as hash, p.user_id
       from report_file f join report r on r.id = f.report_id join person p on p.id = r.person_id order by f.report_id`,
  );
  for (const row of files.rows) {
    const about = `${row.user_id}:${row.hash}`;
    found.push({
      label: 'report files',
      read: (key) => decrypt(key, row, about),
      write: async (key, plain) => {
        const sealed = encrypt(key, plain, about);
        await db.query('update report_file set iv = $1, tag = $2, content = $3 where report_id = $4', [
          sealed.iv, sealed.tag, sealed.content, row.id,
        ]);
      },
    });
  }

  const sealedColumn = (label, sql, table, column, id, about) => async () => {
    const { rows } = await db.query(sql);
    for (const row of rows) {
      const where = about(row);
      found.push({
        label,
        read: (key) => open(key, row[column], where),
        write: (key, plain) => db.query(`update ${table} set ${column} = $1 where ${id} = $2`, [seal(key, plain, where), row[id]]),
      });
    }
  };

  await sealedColumn('person identities',
    'select id, user_id, sealed from person where sealed is not null order by id',
    'person', 'sealed', 'id', (r) => context(r.user_id, r.id, 'identity'))();
  await sealedColumn('health service numbers',
    'select pp.person_id, pp.sealed, p.user_id from person_private pp join person p on p.id = pp.person_id order by pp.person_id',
    'person_private', 'sealed', 'person_id', (r) => context(r.user_id, r.person_id, 'person'))();
  for (const table of ['medicine', 'prescription', 'visit']) {
    await sealedColumn(`${table} records`,
      `select t.id, t.sealed, t.person_id, p.user_id from ${table} t join person p on p.id = t.person_id order by t.id`,
      table, 'sealed', 'id', (r) => context(r.user_id, r.person_id, table))();
  }
  await sealedColumn('prescription guides',
    'select t.id, t.file, t.person_id, p.user_id from prescription t join person p on p.id = t.person_id where t.file is not null order by t.id',
    'prescription', 'file', 'id', (r) => context(r.user_id, r.person_id, 'guide'))();
  await sealedColumn('second-factor secrets',
    'select id, totp_secret from app_user where totp_secret is not null order by id',
    'app_user', 'totp_secret', 'id', (r) => context(r.id, 0, 'totp'))();
  return found;
}

const tally = (list) => {
  const counts = {};
  for (const { label } of list) counts[label] = (counts[label] ?? 0) + 1;
  return counts;
};

/** Opens every sealed value with `key` and changes nothing. Throws at the first that will not open. */
export function verifyAll(pool, key) {
  return transaction(pool, async (db) => {
    const list = await records(db);
    for (const record of list) record.read(key);
    return tally(list);
  });
}

/** Returns how many values of each kind were re-sealed. Throws, with nothing changed, on any failure. */
export async function rekey(pool, oldKey, newKey) {
  if (oldKey.equals(newKey)) throw new Error('The new key is the same as the old one.');
  return transaction(pool, async (db) => {
    // Writers wait, so nothing sealed under the old key can be added while this runs. The server
    // should be stopped anyway: it keeps the old key in memory until it is restarted.
    await db.query(`lock table ${LOCKED.join(', ')} in share row exclusive mode`);
    const list = await records(db);
    for (const record of list) await record.write(newKey, record.read(oldKey));
    // Read back under the new key, from the database, before anything is committed.
    for (const record of await records(db)) record.read(newKey);
    return tally(list);
  });
}
