// The database as lines of JSON, and the way back. Written against the catalog, not against a list
// of tables, so a table added by a later migration is in the backup without anyone remembering.
//
// Why not pg_dump: it is not in the image or on every host, it needs a second tool at the same
// major version as the server, and a managed platform may not let it run. This reads through the
// same connection the app uses, in one repeatable-read transaction so the copy is one moment.
//
// Every value travels as text (bytea as base64), so nothing is rounded on the way: a timestamp
// keeps its microseconds, a number its digits. The schema is not in the file. It is the migrations,
// which a restore applies first; the file lists the ones it was made under.
import { transaction } from '../db.js';

// Sessions and sign-in locks are not data worth keeping: restoring a session would sign someone
// in from a stolen backup, and a lock is only meaningful for the quarter hour it lasts.
// "instance" says which environment owns the database; a restore must not carry it across.
const LEFT_OUT = new Set(['schema_migration', 'session', 'login_failure', 'instance']);
const BATCH = 20;

export async function describeTables(db) {
  const columns = await db.query(
    `select c.relname as "table", a.attname as name, format_type(a.atttypid, a.atttypmod) as type,
            a.attidentity <> '' as identity, a.attnotnull as "notNull", a.attgenerated <> '' as generated
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       join pg_attribute a on a.attrelid = c.oid
      where n.nspname = current_schema() and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
      order by c.relname, a.attnum`,
  );
  const keys = await db.query(
    `select c.relname as "table", array_agg(a.attname::text order by k.ord) as columns
       from pg_index i join pg_class c on c.oid = i.indrelid join pg_namespace n on n.oid = c.relnamespace
       cross join unnest(i.indkey) with ordinality as k(attnum, ord)
       join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
      where i.indisprimary and n.nspname = current_schema() group by c.relname`,
  );
  const links = await db.query(
    `select child.relname as "table", parent.relname as parent,
            (select array_agg(a.attname::text order by k.ord) from unnest(con.conkey) with ordinality as k(attnum, ord)
              join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as columns
       from pg_constraint con join pg_class child on child.oid = con.conrelid
       join pg_class parent on parent.oid = con.confrelid join pg_namespace n on n.oid = child.relnamespace
      where con.contype = 'f' and n.nspname = current_schema()`,
  );

  const tables = new Map();
  for (const row of columns.rows) {
    if (LEFT_OUT.has(row.table)) continue;
    if (!tables.has(row.table)) tables.set(row.table, { name: row.table, columns: [], key: [], links: [] });
    if (!row.generated) tables.get(row.table).columns.push(row);
  }
  for (const row of keys.rows) if (tables.has(row.table)) tables.get(row.table).key = row.columns;
  for (const row of links.rows) {
    const table = tables.get(row.table);
    if (!table || !tables.has(row.parent)) continue;
    const soft = row.columns.every((name) => !table.columns.find((c) => c.name === name).notNull);
    table.links.push({ parent: row.parent, columns: row.columns, soft });
  }
  return orderForLoading([...tables.values()]);
}

/** Parents before children. A link that may be null is "soft": it can be filled in afterwards. */
function orderForLoading(tables) {
  const ordered = [];
  const done = new Set();
  let left = tables;
  while (left.length > 0) {
    const ready = left.filter((t) => t.links.every((l) => l.soft || l.parent === t.name || done.has(l.parent)));
    if (ready.length === 0) throw new Error(`Tables that cannot be ordered for loading: ${left.map((t) => t.name).join(', ')}`);
    // One at a time, in name order, so the file is the same from one run to the next.
    const next = ready.sort((a, b) => a.name.localeCompare(b.name))[0];
    ordered.push(next);
    done.add(next.name);
    left = left.filter((t) => t !== next);
  }
  return ordered;
}

const quote = (name) => `"${name.replaceAll('"', '""')}"`;
const line = (value) => `${JSON.stringify(value)}\n`;

export async function migrationNames(db) {
  const { rows } = await db.query('select name from schema_migration order by name');
  return rows.map((r) => r.name);
}

/** Yields the backup as strings, one JSON line each. */
export async function* dumpLines(pool, { environment = 'production' } = {}) {
  const db = await pool.connect();
  try {
    await db.query('begin isolation level repeatable read read only');
    const tables = await describeTables(db);
    yield line({ t: 'header', format: 1, environment, createdAt: new Date().toISOString(), migrations: await migrationNames(db), tables: tables.map((t) => t.name) });
    const counts = {};
    for (const table of tables) {
      // Aliased by position: three encode() calls would all be called "encode" and collapse into one value.
      const select = table.columns.map((c, i) => `${c.type === 'bytea' ? `encode(${quote(c.name)}, 'base64')` : `${quote(c.name)}::text`} as c${i}`);
      const order = (table.key.length ? table.key : table.columns.map((c) => c.name)).map(quote).join(', ');
      counts[table.name] = 0;
      for (let offset = 0; ; offset += BATCH) {
        const { rows } = await db.query(
          `select ${select.join(', ')} from ${quote(table.name)} order by ${order} limit ${BATCH} offset ${offset}`,
          [],
        );
        if (rows.length === 0) break;
        counts[table.name] += rows.length;
        yield line({ t: 'rows', table: table.name, columns: table.columns.map((c) => c.name), rows: rows.map((r) => Object.values(r)) });
        if (rows.length < BATCH) break;
      }
    }
    yield line({ t: 'end', counts });
  } finally {
    await db.query('rollback').catch(() => {});
    db.release();
  }
}

/** The number of rows now in each table that a backup holds. */
export async function countRows(db) {
  const counts = {};
  for (const table of await describeTables(db)) {
    counts[table.name] = (await db.query(`select count(*)::int as n from ${quote(table.name)}`)).rows[0].n;
  }
  return counts;
}

/**
 * Loads a backup into an empty, migrated database, all or nothing. `lines` is an async iterable of
 * parsed objects. Refuses to touch a database that already holds rows: a restore never merges.
 */
export function restoreLines(pool, lines, { environment = 'production' } = {}) {
  return transaction(pool, async (db) => {
    const tables = new Map((await describeTables(db)).map((t) => [t.name, t]));
    const have = new Set(await migrationNames(db));
    const filled = Object.entries(await countRows(db)).filter(([, n]) => n > 0).map(([name]) => name);
    if (filled.length > 0) throw new Error(`The database is not empty (${filled.join(', ')}). A restore never merges into data.`);

    const loaded = new Set();
    const later = [];
    let counts = null;
    let current = null;
    for await (const entry of lines) {
      if (entry.t === 'header') {
        if (entry.format !== 1) throw new Error(`Unknown backup format ${entry.format}.`);
        // No override, on purpose: the one thing that must never happen is real data in staging.
        if ((entry.environment ?? 'production') !== environment) {
          throw new Error(`This backup comes from ${entry.environment ?? 'production'} and this is ${environment}. A restore only goes back into the environment it came from.`);
        }
        const missing = entry.migrations.filter((name) => !have.has(name));
        if (missing.length > 0) throw new Error(`This backup is from a newer Gota (${missing.join(', ')}). Update first.`);
      } else if (entry.t === 'rows') {
        const table = tables.get(entry.table);
        if (!table) throw new Error(`The backup has a table this Gota does not: ${entry.table}.`);
        // The file lists tables in loading order, so when a new one starts the last is complete.
        if (current && current !== entry.table) loaded.add(current);
        current = entry.table;
        await insertRows(db, table, entry, tables, loaded, later);
      } else if (entry.t === 'end') {
        counts = entry.counts;
      }
    }
    if (!counts) throw new Error('The backup has no end marker: it is incomplete.');

    for (const fix of later) await db.query(fix.sql, fix.values);
    for (const table of tables.values()) {
      for (const column of table.columns.filter((c) => c.identity)) {
        await db.query(
          `select setval(pg_get_serial_sequence($1, $2), coalesce(max(${quote(column.name)}), 1), max(${quote(column.name)}) is not null) from ${quote(table.name)}`,
          [quote(table.name), column.name],
        );
      }
    }
    const now = await countRows(db);
    for (const [name, expected] of Object.entries(counts)) {
      if (now[name] !== expected) throw new Error(`${name}: the backup has ${expected} rows and ${now[name] ?? 0} were restored.`);
    }
    return now;
  });
}

async function insertRows(db, table, entry, tables, loaded, later) {
  const columns = entry.columns.map((name) => {
    const column = table.columns.find((c) => c.name === name);
    if (!column) throw new Error(`The backup has a column ${table.name}.${name} this Gota does not.`);
    return column;
  });
  // A soft link to a table not loaded yet is filled in at the end, so a cycle can be loaded.
  const deferred = table.links.filter((l) => l.soft && l.parent !== table.name && !loaded.has(l.parent) && tables.get(l.parent));
  const deferredColumns = new Set(deferred.flatMap((l) => l.columns));
  const placeholder = (column, i) => (column.type === 'bytea' ? `decode($${i}, 'base64')` : `$${i}::${column.type}`);
  const sql = `insert into ${quote(table.name)} (${columns.map((c) => quote(c.name)).join(', ')}) overriding system value
               values (${columns.map((c, i) => placeholder(c, i + 1)).join(', ')})`;
  for (const row of entry.rows) {
    const values = row.map((value, i) => (deferredColumns.has(columns[i].name) ? null : value));
    await db.query(sql, values);
    row.forEach((value, i) => {
      if (!deferredColumns.has(columns[i].name) || value === null) return;
      const keyAt = table.key.map((name) => entry.columns.indexOf(name));
      later.push({
        sql: `update ${quote(table.name)} set ${quote(columns[i].name)} = ${placeholder(columns[i], 1)}
              where ${table.key.map((name, k) => `${quote(name)} = ${placeholder(table.columns.find((c) => c.name === name), k + 2)}`).join(' and ')}`,
        values: [value, ...keyAt.map((at) => row[at])],
      });
    });
  }
}
