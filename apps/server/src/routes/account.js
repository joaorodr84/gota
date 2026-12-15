import { decrypt, verifyPassword } from '../crypto.js';
import { HttpError, readJson, send } from '../http.js';
import { lockedFor, recordFailure, userKey } from '../login-lock.js';
import { exportMedication } from './medication.js';
import { loadHistory } from './reports.js';

const FORMAT = 'gota-account-export-1';

/**
 * Everything one user owns, in one file (GOTA-83), and the deletion of it.
 *
 * Deleting is one `delete from app_user`: every table that holds the user's data points to it, or
 * to a person of it, with `on delete cascade`, so nothing is listed here that a new table could
 * be left out of. test/account.test.js walks the catalog and fails if a table with a foreign key
 * chain to app_user does not cascade.
 */
export function accountRoutes({ pool, fileKey, secureCookies }) {
  async function exportAccount({ response, user }) {
    const people = (await pool.query('select id, name, birth_date as "birthDate", beneficiary_number as "beneficiaryNumber", reference_choice as "referenceChoice" from person where user_id = $1 order by id', [user.id])).rows;
    const data = [];
    for (const person of people) {
      const history = await loadHistory(pool, person, user);
      // The original PDFs are kept as the lab issued them, so the file can rebuild a person without the app.
      const files = (await pool.query(
        `select r.id, r.file_name, r.file_sha256, f.iv, f.tag, f.content
         from report r join report_file f on f.report_id = r.id where r.person_id = $1 order by r.id`,
        [person.id],
      )).rows.map((row) => ({
        reportId: row.id,
        fileName: row.file_name,
        pdfBase64: decrypt(fileKey, row, `${user.id}:${row.file_sha256}`).toString('base64'),
      }));
      data.push({ ...history, files, medication: await exportMedication(pool, fileKey, user, person) });
    }
    const { rows } = await pool.query('select theme, warn_days as "warnDays", max_months as "maxMonths", default_person_id as "defaultPersonId" from app_user where id = $1', [user.id]);
    send(response, 200, {
      format: FORMAT,
      exportedAt: new Date().toISOString(),
      account: { username: user.username, ...rows[0] },
      people: data,
      // Said in the file itself, so nobody who later opens it believes it is complete.
      notes: [
        'The pharmacy access and option codes of prescriptions, and the guide PDFs that print them, are left out: they would let anyone holding this file collect the medicine.',
        'The password, the two-factor secret and the recovery codes are not included.',
      ],
    }, { 'content-disposition': 'attachment; filename="gota-account.json"' });
  }

  /**
   * The password is asked again and the user name is typed: a session left open on a shared
   * computer must not be enough to erase a household's records. Two factor is not asked again;
   * that would lock out someone who lost the device, who is exactly who may want to leave.
   */
  async function deleteAccount({ request, response, user }) {
    const { password, confirm } = await readJson(request);
    if (typeof password !== 'string' || typeof confirm !== 'string') throw new HttpError(400, 'bad_request');
    if (confirm.trim().toLowerCase() !== user.username) throw new HttpError(400, 'confirm_mismatch');
    // A stolen session must not be a way to guess the password: the sign-in lock counts these too.
    const key = userKey(user.username);
    if (await lockedFor(pool, key, key)) throw new HttpError(429, 'too_many_attempts');
    const { rows } = await pool.query('select password_hash from app_user where id = $1', [user.id]);
    if (!(await verifyPassword(password, rows[0].password_hash))) {
      await recordFailure(pool, [key]);
      throw new HttpError(403, 'wrong_password');
    }
    await pool.query('delete from app_user where id = $1', [user.id]);
    send(response, 204, undefined, {
      'set-cookie': `gota_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secureCookies ? '; Secure' : ''}`,
    });
  }

  return [
    ['GET', '/api/me/export', exportAccount],
    ['DELETE', '/api/me', deleteAccount],
  ];
}
