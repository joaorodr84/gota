import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPages, parseReport } from '@gota/parsers';
import { decrypt, encrypt, sha256 } from '../crypto.js';
import { transaction } from '../db.js';
import { HttpError, readBody, send } from '../http.js';
import { ownPerson } from './people.js';

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
const PARSER_VERSION = '0.1.0';

/** The upload is parsed here every time: results sent by a browser are never trusted. */
async function readReport(request) {
  const file = await readBody(request, MAX_PDF_BYTES);
  if (!file.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new HttpError(415, 'not_a_pdf');
  let pages;
  try {
    // PDF.js takes over the memory it is given, so it gets a copy.
    pages = await extractPages(pdfjs, new Uint8Array(file));
  } catch {
    throw new HttpError(422, 'unreadable_pdf');
  }
  let parsed;
  try {
    parsed = parseReport(pages);
  } catch {
    throw new HttpError(422, 'unknown_lab');
  }
  return { file, parsed, hash: sha256(file).toString('hex') };
}

const plainName = (name) => (name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

function fileName(request) {
  let name = '';
  try {
    name = decodeURIComponent(request.headers['x-file-name'] ?? '');
  } catch {
    // A badly encoded name is replaced, not rejected.
  }
  return name.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 150) || 'report.pdf';
}

export function reportRoutes({ pool, fileKey }) {
  async function preview({ request, response, user }) {
    const { parsed, hash } = await readReport(request);
    const { rows: people } = await pool.query(
      `select p.id, p.name, p.beneficiary_number as number, p.birth_date as born,
         exists (select 1 from report r where r.person_id = p.id and r.file_sha256 = $2) as has_file
       from person p where p.user_id = $1`,
      [user.id, hash],
    );
    const { patient } = parsed;
    const match = people.find(
      (p) =>
        (patient.beneficiaryNumber && p.number === patient.beneficiaryNumber) ||
        (patient.name && plainName(p.name) === plainName(patient.name)),
    );
    send(response, 200, {
      ...parsed,
      suggestedPersonId: match?.id ?? null,
      savedFor: people.filter((p) => p.has_file).map((p) => p.id),
    });
  }

  async function save({ request, response, user, params, url }) {
    const person = await ownPerson(pool, user, params.id);
    const { file, parsed, hash } = await readReport(request);
    if (parsed.warnings.length > 0 && url.searchParams.get('acceptWarnings') !== '1') {
      throw new HttpError(409, 'has_warnings', { warnings: parsed.warnings });
    }
    if (!parsed.collectedOn) throw new HttpError(422, 'no_date');

    const id = await transaction(pool, async (db) => {
      const inserted = await db.query(
        `insert into report (person_id, lab, collected_on, report_number, requested_by, notes,
           warnings, file_name, file_sha256, parser_version)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         on conflict (person_id, file_sha256) do nothing returning id`,
        [person.id, parsed.lab, parsed.collectedOn, parsed.reportNumber, parsed.requestedBy,
          JSON.stringify(parsed.notes), JSON.stringify(parsed.warnings), fileName(request), hash, PARSER_VERSION],
      );
      if (!inserted.rows[0]) throw new HttpError(409, 'already_saved');
      const reportId = inserted.rows[0].id;
      const sealed = encrypt(fileKey, file, `${user.id}:${hash}`);
      await db.query('insert into report_file values ($1, $2, $3, $4)', [reportId, sealed.iv, sealed.tag, sealed.content]);

      for (const [position, r] of parsed.results.entries()) {
        const isNumber = typeof r.value === 'number';
        const { low = null, high = null } = r.reference ?? {};
        await db.query(
          `insert into result (report_id, position, test_id, specimen, value_number, value_text,
             comparator, unit, ref_low, ref_high, printed_value, printed_unit, alternate)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [reportId, position, r.test, r.specimen, isNumber ? r.value : null, isNumber ? null : r.value,
            r.comparator, r.unit, low, high, r.printed.value, r.printed.unit, r.alternate ?? null],
        );
        if (low === null && high === null) continue;
        await db.query(
          `insert into reference_range (user_id, lab, test_id, low, high, unit, first_seen, last_seen)
           values ($1,$2,$3,$4,$5,$6,$7,$7)
           on conflict (user_id, lab, test_id, low, high, unit) do update set
             first_seen = least(reference_range.first_seen, excluded.first_seen),
             last_seen = greatest(reference_range.last_seen, excluded.last_seen)`,
          [user.id, parsed.lab, r.test, low, high, r.unit, parsed.collectedOn],
        );
      }
      return reportId;
    });
    send(response, 201, { id });
  }

  async function history({ response, user, params }) {
    const person = await ownPerson(pool, user, params.id);
    send(response, 200, await loadHistory(person, user));
  }

  async function loadHistory(person, user) {
    const reports = await pool.query(
      `select id, lab, collected_on as "collectedOn", report_number as "reportNumber",
         requested_by as "requestedBy", notes, warnings, file_name as "fileName"
       from report where person_id = $1 order by collected_on, id`,
      [person.id],
    );
    const results = await pool.query(
      `select t.report_id as "reportId", t.test_id as test, t.specimen,
         t.value_number as number, t.value_text as text, t.comparator, t.unit,
         t.ref_low as low, t.ref_high as high, t.printed_value as "printedValue",
         t.printed_unit as "printedUnit", t.alternate
       from result t join report r on r.id = t.report_id
       where r.person_id = $1 order by r.collected_on, r.id, t.position`,
      [person.id],
    );
    const references = await pool.query(
      `select id, lab, test_id as test, low, high, unit, first_seen as "firstSeen", last_seen as "lastSeen"
       from reference_range where user_id = $1 order by lab, test_id, last_seen`,
      [user.id],
    );
    return { person, reports: reports.rows, results: results.rows, references: references.rows };
  }

  async function exportPerson({ response, user, params }) {
    const person = await ownPerson(pool, user, params.id);
    send(response, 200, await loadHistory(person, user), {
      'content-disposition': `attachment; filename="gota-person-${person.id}.json"`,
    });
  }

  async function ownReport(user, id) {
    const { rows } = await pool.query(
      `select r.id, r.file_name, r.file_sha256, f.iv, f.tag, f.content
       from report r join person p on p.id = r.person_id join report_file f on f.report_id = r.id
       where r.id = $1 and p.user_id = $2`,
      [Number(id), user.id],
    );
    if (!rows[0]) throw new HttpError(404, 'not_found');
    return rows[0];
  }

  async function download({ response, user, params }) {
    const report = await ownReport(user, params.id);
    const file = decrypt(fileKey, report, `${user.id}:${report.file_sha256}`);
    send(response, 200, file, {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(report.file_name)}`,
    });
  }

  async function remove({ response, user, params }) {
    const report = await ownReport(user, params.id);
    await pool.query('delete from report where id = $1', [report.id]);
    send(response, 204);
  }

  return [
    ['POST', '/api/parse', preview],
    ['POST', '/api/people/:id/reports', save],
    ['GET', '/api/people/:id/history', history],
    ['GET', '/api/people/:id/export', exportPerson],
    ['GET', '/api/reports/:id/file', download],
    ['DELETE', '/api/reports/:id', remove],
  ];
}
