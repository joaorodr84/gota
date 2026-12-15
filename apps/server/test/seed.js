// Invented rows for tests that need a database with every kind of sealed value in it.
import { encrypt, sha256 } from '../src/crypto.js';
import { createPool, migrate } from '../src/db.js';
import { medicationStore } from '../src/medication-store.js';
import { context, sealJson } from '../src/sealed.js';
import { enrolTotp } from '../src/totp-store.js';

export const PDF = Buffer.from('%PDF-1.4 invented report');
export const GUIDE = Buffer.from('%PDF-1.4 invented guide');
export const TOKEN = 'invented-session-token';

/** A pool whose connections live in their own schema, created empty. Never "public". */
export async function schemaPool(url, schema) {
  const admin = createPool(url);
  await admin.query(`drop schema if exists ${schema} cascade; create schema ${schema}`);
  await admin.end();
  const inSchema = new URL(url);
  inSchema.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool(inSchema.toString());
  return { pool, drop: () => pool.query(`drop schema if exists ${schema} cascade`) };
}

export async function seed(pool, key, { username = 'ana', token = TOKEN } = {}) {
  await migrate(pool);
  const user = (await pool.query(`insert into app_user (username, password_hash) values ($1, 'x') returning id`, [username])).rows[0];
  const person = (await pool.query(`insert into person (user_id, name) values ($1, 'Pessoa Exemplo') returning id`, [user.id])).rows[0];
  await pool.query('update app_user set default_person_id = $1 where id = $2', [person.id, user.id]);
  const hash = 'a'.repeat(64);
  const report = (await pool.query(
    `insert into report (person_id, lab, collected_on, notes, warnings, file_name, file_sha256, parser_version)
     values ($1, 'LAB', '2026-01-02', '["uma nota"]', '[]', 'r.pdf', $2, '0') returning id`, [person.id, hash])).rows[0];
  const sealed = encrypt(key, PDF, `${user.id}:${hash}`);
  await pool.query('insert into report_file values ($1, $2, $3, $4)', [report.id, sealed.iv, sealed.tag, sealed.content]);
  await pool.query('insert into person_private values ($1, $2)', [person.id, sealJson(key, { healthNumber: '123456789' }, context(user.id, person.id, 'person'))]);
  const store = medicationStore(key, user, person);
  await store.insert(pool, 'medicine', { name: 'Medicamento Exemplo' });
  const prescription = await store.insert(pool, 'prescription', { items: [] });
  await store.insert(pool, 'visit', { date: '2026-01-03' });
  await store.setFile(pool, prescription, GUIDE);
  await enrolTotp(pool, key, username);
  await pool.query(`insert into session values ($1, $2, now() + interval '1 day')`, [sha256(token), user.id]);
  await pool.query(`insert into login_failure values ('user:ghost', 3, now() + interval '5 minutes') on conflict do nothing`);
  return { user: user.id, person: person.id, report: report.id, prescription };
}
