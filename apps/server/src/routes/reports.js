import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPages, parseReport } from '@gota/parsers';
import { decrypt, encrypt, sha256 } from '../crypto.js';
import { transaction } from '../db.js';
import { HttpError, readBody, readJson, send } from '../http.js';
import { checkImport, sameReport } from '../import.js';
import { exportMedication } from './medication.js';
import { listPeople } from '../person-store.js';
import { ownPerson } from './people.js';
import { LIMITS, ocrGate, readPdfPages } from '../limits.js';
import { MAX_SCAN_PAGES, ocrPdf } from '../scan.js';

export const MAX_PDF_BYTES = LIMITS.fileBytes;
const PARSER_VERSION = '0.1.0';
// Stands in the parser version of a report that came from a data file and has no PDF.
const IMPORTED = 'import';
// Old values imported from a later report's history column: only part of the report of that date.
const EARLIER = 'import-earlier';
const MAX_IMPORT_BYTES = LIMITS.importBytes;

async function readPdf(request) {
  const file = await readBody(request, MAX_PDF_BYTES);
  if (!file.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new HttpError(415, 'not_a_pdf');
  let pages;
  try {
    // PDF.js takes over the memory it is given, so it gets a copy.
    pages = await readPdfPages(extractPages, pdfjs, new Uint8Array(file));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, 'unreadable_pdf');
  }
  return { file, pages };
}

/** The upload is parsed here every time: results sent by a browser are never trusted. */
async function readReport(request) {
  const { file, pages } = await readPdf(request);
  if (pages.every((words) => words.length === 0)) throw new HttpError(422, 'scanned_pdf');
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

/** The patient's person among the user's, by beneficiary number or name. */
const matchPerson = (people, patient) =>
  people.find(
    (p) =>
      (patient.beneficiaryNumber && p.beneficiaryNumber === patient.beneficiaryNumber) ||
      (patient.name && plainName(p.name) === plainName(patient.name)),
  );

/** The report's row, or undefined when this person already has these bytes. */
async function insertReport(db, personId, report, file) {
  const { rows } = await db.query(
    `insert into report (person_id, lab, collected_on, report_number, requested_by, notes,
       warnings, file_name, file_sha256, parser_version)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     on conflict (person_id, file_sha256) do nothing returning id`,
    [personId, report.lab, report.collectedOn, report.reportNumber, report.requestedBy,
      JSON.stringify(report.notes), JSON.stringify(report.warnings), file.name, file.hash, file.version],
  );
  return rows[0]?.id;
}

/** A report's results, and the limits it shows its lab to use. */
async function insertResults(db, userId, reportId, report) {
  for (const [position, r] of report.results.entries()) {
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
      [userId, report.lab, r.test, low, high, r.unit, report.collectedOn],
    );
  }
}

/**
 * A report that has a test on a date replaces the earlier value of it, whichever was saved first,
 * so one measurement is never drawn twice. The lab is not compared: an earlier value's is inferred.
 */
async function dropCovered(db, personId) {
  await db.query(
    `delete from result t using report e
     where t.report_id = e.id and e.person_id = $1 and e.parser_version = $2 and exists (
       select 1 from report r join result o on o.report_id = r.id
       where r.person_id = e.person_id and r.parser_version <> $2
         and r.collected_on = e.collected_on and o.test_id = t.test_id)`,
    [personId, EARLIER],
  );
  await db.query(
    `delete from report e where e.person_id = $1 and e.parser_version = $2
       and not exists (select 1 from result t where t.report_id = e.id)`,
    [personId, EARLIER],
  );
}

/** "date test" of everything these people have, from a report or an earlier value. */
const savedValues = async (db, personIds) =>
  (await db.query(
    `select r.person_id as "personId", r.collected_on || ' ' || t.test_id as key
     from result t join report r on r.id = t.report_id where r.person_id = any($1)`,
    [personIds],
  )).rows;

const valueKey = (entry, result) => `${entry.collectedOn} ${result.test}`;

/** What a person already has, in the shape sameReport compares. Earlier values are not a report. */
const savedReports = async (db, personIds) =>
  (await db.query(
    `select person_id as "personId", lab, collected_on as "collectedOn", report_number as "reportNumber",
       parser_version as version
     from report where person_id = any($1) and parser_version <> $2`,
    [personIds, EARLIER],
  )).rows;

/** Checked again on saving: what the preview answered is not taken back from the browser. */
function checked(data) {
  const result = checkImport(data);
  if (result.problems.length > 0) throw new HttpError(422, 'bad_import', { problems: result.problems });
  return result;
}

/** One person's reports, results and reference ranges: the history screen and both exports. */
export async function loadHistory(pool, person, user) {
  const reports = await pool.query(
    `select id, lab, collected_on as "collectedOn", report_number as "reportNumber",
       requested_by as "requestedBy", notes, warnings, file_name as "fileName",
       parser_version in ('import', 'import-earlier') as imported,
       parser_version = 'import-earlier' as earlier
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

export function reportRoutes({ pool, fileKey }) {
  // A draft only: nothing is stored, and a lab without a parser still gets its page pictures.
  async function scan({ request, response }) {
    const { file, pages } = await readPdf(request);
    if (pages.length > MAX_SCAN_PAGES) throw new HttpError(422, 'too_many_pages');
    const read = await ocrGate.run(() => ocrPdf(file, pages.length));
    let parsed = null;
    try {
      parsed = parseReport(read.pages, { scanned: true });
    } catch {
      // No parser knows it: the user types the values beside the pictures.
    }
    send(response, 200, { parsed, images: read.images });
  }

  async function preview({ request, response, user }) {
    const { parsed, hash } = await readReport(request);
    const people = await listPeople(pool, fileKey, user.id);
    const { rows: withFile } = await pool.query(
      `select distinct r.person_id from report r join person p on p.id = r.person_id
       where p.user_id = $1 and r.file_sha256 = $2`,
      [user.id, hash],
    );
    const hasFile = new Set(withFile.map((r) => r.person_id));
    for (const person of people) person.has_file = hasFile.has(person.id);
    const { patient } = parsed;
    const match = matchPerson(people, patient);
    send(response, 200, {
      ...parsed,
      suggestedPersonId: match?.id ?? null,
      savedFor: people.filter((p) => p.has_file).map((p) => p.id),
    });
  }

  async function save({ request, response, user, params, url }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const { file, parsed, hash } = await readReport(request);
    if (parsed.warnings.length > 0 && url.searchParams.get('acceptWarnings') !== '1') {
      throw new HttpError(409, 'has_warnings', { warnings: parsed.warnings });
    }
    if (!parsed.collectedOn) throw new HttpError(422, 'no_date');

    const id = await transaction(pool, async (db) => {
      // An imported copy has no file, so only lab, date and number can give it away.
      const saved = await savedReports(db, [person.id]);
      if (saved.some((r) => r.version === IMPORTED && sameReport(r, parsed))) {
        throw new HttpError(409, 'already_imported');
      }
      const reportId = await insertReport(db, person.id, parsed, { name: fileName(request), hash, version: PARSER_VERSION });
      if (!reportId) throw new HttpError(409, 'already_saved');
      const sealed = encrypt(fileKey, file, `${user.id}:${hash}`);
      await db.query('insert into report_file values ($1, $2, $3, $4)', [reportId, sealed.iv, sealed.tag, sealed.content]);
      await insertResults(db, user.id, reportId, parsed);
      await dropCovered(db, person.id);
      return reportId;
    });
    send(response, 201, { id });
  }

  async function previewImport({ request, response, user }) {
    const { data } = await readJson(request, MAX_IMPORT_BYTES);
    const { person, reports, earlier } = checked(data);
    const people = await listPeople(pool, fileKey, user.id);
    const saved = await savedReports(pool, people.map((p) => p.id));
    const values = await savedValues(pool, people.map((p) => p.id));
    const has = new Set(values.map((v) => `${v.personId} ${v.key}`));
    send(response, 200, {
      person,
      earlier: earlier.map((entry) => ({
        ...entry,
        savedFor: people.map((p) => p.id).filter((id) => entry.results.every((r) => has.has(`${id} ${valueKey(entry, r)}`))),
      })),
      suggestedPersonId: matchPerson(people, person)?.id ?? null,
      reports: reports.map((report) => ({
        ...report,
        savedFor: [...new Set(saved.filter((r) => sameReport(r, report)).map((r) => r.personId))],
      })),
    });
  }

  async function saveImport({ request, response, user, params, url }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const { data, fileName: name } = await readJson(request, MAX_IMPORT_BYTES);
    const { reports, earlier } = checked(data);
    const cleanName = String(name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 150) || 'report.json';

    const counts = await transaction(pool, async (db) => {
      // Two saves at once must not both find the report missing.
      await db.query('select 1 from person where id = $1 for update', [person.id]);
      const saved = await savedReports(db, [person.id]);
      const fresh = reports.filter((report) => !saved.some((r) => sameReport(r, report)));
      const has = new Set((await savedValues(db, [person.id])).map((v) => v.key));
      for (const report of fresh) for (const r of report.results) has.add(valueKey(report, r));
      const older = earlier
        .map((entry) => ({ ...entry, results: entry.results.filter((r) => !has.has(valueKey(entry, r))) }))
        .filter((entry) => entry.results.length > 0);
      const warnings = [...fresh, ...older].flatMap((r) => r.warnings);
      if (warnings.length > 0 && url.searchParams.get('acceptWarnings') !== '1') {
        throw new HttpError(409, 'has_warnings', { warnings });
      }
      for (const report of fresh) {
        const hash = sha256(Buffer.from(JSON.stringify(report))).toString('hex');
        const reportId = await insertReport(db, person.id, report, { name: cleanName, hash, version: IMPORTED });
        if (reportId) await insertResults(db, user.id, reportId, report);
      }
      for (const entry of older) {
        const report = { ...entry, reportNumber: null, requestedBy: null, notes: [] };
        const hash = sha256(Buffer.from(JSON.stringify(report))).toString('hex');
        const reportId = await insertReport(db, person.id, report, { name: cleanName, hash, version: EARLIER });
        if (reportId) await insertResults(db, user.id, reportId, report);
      }
      await dropCovered(db, person.id);
      return { saved: fresh.length, earlier: older.reduce((n, e) => n + e.results.length, 0) };
    });
    send(response, 201, { ...counts, skipped: reports.length - counts.saved });
  }

  async function history({ response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    send(response, 200, await loadHistory(pool, person, user));
  }

  async function exportPerson({ response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const data = { ...(await loadHistory(pool, person, user)), medication: await exportMedication(pool, fileKey, user, person) };
    send(response, 200, data, {
      'content-disposition': `attachment; filename="gota-person-${person.id}.json"`,
    });
  }

  async function ownReport(user, id) {
    const { rows } = await pool.query(
      `select r.id, r.file_name, r.file_sha256, f.iv, f.tag, f.content
       from report r join person p on p.id = r.person_id left join report_file f on f.report_id = r.id
       where r.id = $1 and p.user_id = $2`,
      [Number(id), user.id],
    );
    if (!rows[0]) throw new HttpError(404, 'not_found');
    return rows[0];
  }

  async function download({ response, user, params }) {
    const report = await ownReport(user, params.id);
    // An imported report has no file.
    if (!report.content) throw new HttpError(404, 'not_found');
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
    ['POST', '/api/scan', scan],
    ['POST', '/api/people/:id/reports', save],
    ['POST', '/api/import/preview', previewImport],
    ['POST', '/api/people/:id/import', saveImport],
    ['GET', '/api/people/:id/history', history],
    ['GET', '/api/people/:id/export', exportPerson],
    ['GET', '/api/reports/:id/file', download],
    ['DELETE', '/api/reports/:id', remove],
  ];
}
