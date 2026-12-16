import { randomBytes } from 'node:crypto';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPages, isGuide, parseGuide } from '@gota/parsers';
import { transaction } from '../db.js';
import { HttpError, readBody, readJson, send } from '../http.js';
import { LIMITS, parseGate, readPdfPages } from '../limits.js';
import * as input from '../medication-input.js';
import { medicationStore, moveMedication } from '../medication-store.js';
import { context, open, openJson, sealJson } from '../sealed.js';
import { readMedicationWorkbook } from '../workbook.js';
import { ownPerson } from './people.js';

const MAX_PDF_BYTES = LIMITS.fileBytes;

const plain = (value) => (value ?? '').normalize('NFD').replace(/\p{M}|\s/gu, '').toLowerCase();

/** A medicine already listed with the same substance and strength, if there is exactly one. */
export function sameMedicine(medicines, item) {
  const found = medicines.filter(
    (m) => plain(m.name) === plain(item.substance) && plain(m.strength) === plain(item.strength),
  );
  return found.length === 1 ? found[0] : null;
}

export const newItemId = () => randomBytes(6).toString('hex');

/** Everything about a person's medication, as the screens use it. */
export async function loadMedication(db, key, user, person) {
  const store = medicationStore(key, user, person);
  const { rows } = await db.query('select sealed from person_private where person_id = $1', [person.id]);
  return {
    healthNumber: rows[0] ? openJson(key, rows[0].sealed, context(user.id, person.id, 'person')).healthNumber : '',
    medicines: await store.list(db, 'medicine'),
    prescriptions: await store.list(db, 'prescription'),
    visits: await store.list(db, 'visit'),
  };
}

/** For the data export: the two codes would let a pharmacy dispense, so they stay behind. */
export async function exportMedication(db, key, user, person) {
  const data = await loadMedication(db, key, user, person);
  return {
    ...data,
    prescriptions: data.prescriptions.map(({ accessCode, optionCode, hasFile, ...rest }) => rest),
  };
}

async function readGuide(request) {
  const file = await readBody(request, MAX_PDF_BYTES);
  if (!file.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new HttpError(415, 'not_a_pdf');
  let pages;
  try {
    pages = await readPdfPages(extractPages, pdfjs, new Uint8Array(file));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, 'unreadable_pdf');
  }
  if (!isGuide(pages)) throw new HttpError(422, 'not_a_guide');
  return { file, guide: parseGuide(pages) };
}

/** What is kept of a guide. Without these an item cannot be counted, so none may be missing. */
function fromGuide(guide) {
  const complete = guide.prescriptionNumber && guide.issuedOn && guide.items.length > 0 &&
    guide.items.every((item) => item.quantity !== null && item.validUntil !== null);
  if (!complete) throw new HttpError(422, 'incomplete_guide', { warnings: guide.warnings });
  return {
    source: 'guide',
    number: guide.prescriptionNumber,
    issuedOn: guide.issuedOn,
    doctor: guide.prescriber ?? '',
    reason: '',
    accessCode: guide.accessCode ?? '',
    optionCode: guide.optionCode ?? '',
    items: guide.items.map(({ line, quantity, maxCost, ...item }) => ({
      id: newItemId(),
      medicineId: null,
      packages: quantity,
      collectedBefore: 0,
      ...item,
    })),
  };
}

export function medicationRoutes({ pool, fileKey }) {
  /** One change at a time per person, so two saves cannot both find something missing. */
  const change = (user, person, work) =>
    transaction(pool, async (db) => {
      await db.query('select 1 from person where id = $1 for update', [person.id]);
      return work(db, medicationStore(fileKey, user, person));
    });

  async function read({ response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    send(response, 200, await loadMedication(pool, fileKey, user, person));
  }

  async function previewGuide({ request, response }) {
    const { guide } = await readGuide(request);
    send(response, 200, guide);
  }

  async function saveGuide({ request, response, user, params, url }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const { file, guide } = await readGuide(request);
    const record = fromGuide(guide);
    if (guide.warnings.length > 0 && url.searchParams.get('acceptWarnings') !== '1') {
      throw new HttpError(409, 'has_warnings', { warnings: guide.warnings });
    }
    const id = await change(user, person, async (db, store) => {
      const saved = await store.list(db, 'prescription');
      if (saved.some((p) => p.number === record.number)) throw new HttpError(409, 'already_saved');
      const known = await store.list(db, 'medicine');
      for (const item of record.items) item.medicineId = sameMedicine(known, item)?.id ?? null;
      const created = await store.insert(db, 'prescription', record);
      await store.setFile(db, created, file);
      return created;
    });
    send(response, 201, { id });
  }

  /** The person a record belongs to, if it is this user's. */
  async function ownRecord(user, table, id) {
    const { rows } = await pool.query(
      `select t.person_id from ${table} t join person p on p.id = t.person_id where t.id = $1 and p.user_id = $2`,
      [Number(id), user.id],
    );
    if (!rows[0]) throw new HttpError(404, 'not_found');
    return ownPerson(pool, fileKey, user, rows[0].person_id);
  }

  async function guideFile({ response, user, params }) {
    const person = await ownRecord(user, 'prescription', params.id);
    const { rows } = await pool.query('select file from prescription where id = $1', [Number(params.id)]);
    if (!rows[0].file) throw new HttpError(404, 'not_found');
    send(response, 200, open(fileKey, rows[0].file, context(user.id, person.id, 'guide')), {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="guide-${Number(params.id)}.pdf"`,
    });
  }

  async function removePrescription({ response, user, params }) {
    const person = await ownRecord(user, 'prescription', params.id);
    const gone = Number(params.id);
    await change(user, person, async (db, store) => {
      // Its lines leave the visits too, and a visit with nothing else in it goes with them.
      for (const { id, ...visit } of await store.list(db, 'visit')) {
        const items = visit.items.filter((line) => line.prescriptionId !== gone);
        if (items.length === visit.items.length) continue;
        await (items.length === 0 ? store.remove(db, 'visit', id) : store.update(db, 'visit', id, { ...visit, items }));
      }
      await store.remove(db, 'prescription', gone);
    });
    send(response, 204);
  }

  /** Points the given prescription items at a medicine. */
  async function link(db, store, links, medicineId) {
    if (!Array.isArray(links) || links.length === 0) return;
    const saved = await store.list(db, 'prescription');
    for (const { id, hasFile, ...record } of saved) {
      const wanted = links.filter((l) => l?.prescriptionId === id).map((l) => l.itemId);
      if (!record.items.some((item) => wanted.includes(item.id))) continue;
      const items = record.items.map((item) => (wanted.includes(item.id) ? { ...item, medicineId } : item));
      await store.update(db, 'prescription', id, { ...record, items });
    }
  }

  async function createMedicine({ request, response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const body = await readJson(request);
    const record = input.medicine(body);
    const id = await change(user, person, async (db, store) => {
      const created = await store.insert(db, 'medicine', record);
      await link(db, store, body.links, created);
      return created;
    });
    send(response, 201, { id });
  }

  async function updateMedicine({ request, response, user, params }) {
    const person = await ownRecord(user, 'medicine', params.id);
    const id = Number(params.id);
    const body = await readJson(request);
    await change(user, person, async (db, store) => {
      const before = (await store.list(db, 'medicine')).find((m) => m.id === id);
      await store.update(db, 'medicine', id, input.medicine(body, before));
      await link(db, store, body.links, id);
    });
    send(response, 204);
  }

  // Prescriptions keep their own description of each item, so they stay readable without it.
  async function removeMedicine({ response, user, params }) {
    const person = await ownRecord(user, 'medicine', params.id);
    const id = Number(params.id);
    await change(user, person, async (db, store) => {
      for (const { id: prescriptionId, hasFile, ...record } of await store.list(db, 'prescription')) {
        if (!record.items.some((item) => item.medicineId === id)) continue;
        const items = record.items.map((item) => (item.medicineId === id ? { ...item, medicineId: null } : item));
        await store.update(db, 'prescription', prescriptionId, { ...record, items });
      }
      await store.remove(db, 'medicine', id);
    });
    send(response, 204);
  }

  const sameNumber = (a, b) => a.number && a.number.replace(/\s/g, '') === b.number.replace(/\s/g, '');

  /** Items may only point at this person's medicines. */
  async function checkMedicines(db, store, record) {
    const ids = new Set((await store.list(db, 'medicine')).map((m) => m.id));
    if (record.items.some((item) => item.medicineId !== null && !ids.has(item.medicineId))) {
      throw new HttpError(400, 'bad_request');
    }
  }

  async function createPrescription({ request, response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const record = input.prescription(await readJson(request), newItemId);
    const id = await change(user, person, async (db, store) => {
      await checkMedicines(db, store, record);
      if ((await store.list(db, 'prescription')).some((p) => sameNumber(p, record))) {
        throw new HttpError(409, 'already_saved');
      }
      return store.insert(db, 'prescription', record);
    });
    send(response, 201, { id });
  }

  async function updatePrescription({ request, response, user, params }) {
    const person = await ownRecord(user, 'prescription', params.id);
    const id = Number(params.id);
    const body = await readJson(request);
    await change(user, person, async (db, store) => {
      const saved = await store.list(db, 'prescription');
      const before = saved.find((p) => p.id === id);
      const record = input.prescription(body, newItemId, before);
      await checkMedicines(db, store, record);
      if (saved.some((p) => p.id !== id && sameNumber(p, record))) throw new HttpError(409, 'already_saved');
      await store.update(db, 'prescription', id, record);
    });
    send(response, 204);
  }

  /** No line may be collected more times than it was prescribed, counting the other visits. */
  async function checkVisit(db, store, record, visitId = null) {
    const prescriptions = await store.list(db, 'prescription');
    const others = (await store.list(db, 'visit')).filter((v) => v.id !== visitId).flatMap((v) => v.items);
    const wanted = new Map();
    for (const line of record.items) {
      const item = prescriptions.find((p) => p.id === line.prescriptionId)?.items.find((i) => i.id === line.itemId);
      if (!item) throw new HttpError(400, 'bad_request');
      const key = `${line.prescriptionId} ${line.itemId}`;
      wanted.set(key, (wanted.get(key) ?? 0) + line.packages);
      const taken = others
        .filter((o) => o.prescriptionId === line.prescriptionId && o.itemId === line.itemId)
        .reduce((sum, o) => sum + o.packages, 0);
      if (wanted.get(key) + taken + item.collectedBefore > item.packages) throw new HttpError(409, 'too_many_packages');
    }
  }

  async function createVisit({ request, response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const record = input.visit(await readJson(request));
    const id = await change(user, person, async (db, store) => {
      await checkVisit(db, store, record);
      return store.insert(db, 'visit', record);
    });
    send(response, 201, { id });
  }

  async function updateVisit({ request, response, user, params }) {
    const person = await ownRecord(user, 'visit', params.id);
    const id = Number(params.id);
    const body = await readJson(request);
    await change(user, person, async (db, store) => {
      const before = (await store.list(db, 'visit')).find((v) => v.id === id);
      const record = input.visit(body, new Date(), before);
      await checkVisit(db, store, record, id);
      await store.update(db, 'visit', id, record);
    });
    send(response, 204);
  }

  async function removeVisit({ response, user, params }) {
    const person = await ownRecord(user, 'visit', params.id);
    await change(user, person, (db, store) => store.remove(db, 'visit', Number(params.id)));
    send(response, 204);
  }

  async function setHealthNumber({ request, response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const healthNumber = input.text((await readJson(request)).healthNumber, 20);
    await pool.query(
      `insert into person_private (person_id, sealed) values ($1, $2)
       on conflict (person_id) do update set sealed = excluded.sealed`,
      [person.id, sealJson(fileKey, { healthNumber }, context(user.id, person.id, 'person'))],
    );
    send(response, 204);
  }

  async function previewWorkbook({ request, response }) {
    const file = await readBody(request, MAX_PDF_BYTES);
    let read;
    try {
      // Inside the gate like a PDF: unpacking is synchronous work that holds the whole server.
      read = await parseGate.run(async () => readMedicationWorkbook(file));
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(422, 'not_a_workbook');
    }
    send(response, 200, read);
  }

  // What comes back from the preview is checked like anything typed in.
  async function saveWorkbook({ request, response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const body = await readJson(request, LIMITS.importBytes);
    if (!Array.isArray(body.medicines) || !Array.isArray(body.prescriptions)) throw new HttpError(400, 'bad_request');
    if (body.medicines.length > 500 || body.prescriptions.length > 500) throw new HttpError(400, 'bad_request');
    const medicines = body.medicines.map((m) => ({
      key: input.text(m?.key, 300),
      // An in-use medicine with no amount is taken as needed rather than refused.
      record: input.medicine({ ...m, unitsAtHome: null }),
    }));

    const counts = await change(user, person, async (db, store) => {
      const byKey = new Map();
      const known = await store.list(db, 'medicine');
      let added = 0;
      for (const { key, record } of medicines) {
        const same = sameMedicine(known, { substance: record.name, strength: record.strength });
        const id = same?.id ?? (await store.insert(db, 'medicine', record));
        if (!same) added += 1;
        byKey.set(key, id);
      }
      const saved = await store.list(db, 'prescription');
      let prescriptions = 0;
      for (const wanted of body.prescriptions) {
        if (!Array.isArray(wanted?.items)) throw new HttpError(400, 'bad_request');
        const record = input.prescription({
          ...wanted,
          items: wanted.items.map((item) => ({ ...item, id: undefined, medicineId: byKey.get(item?.medicine) ?? null })),
        }, newItemId);
        if (saved.some((p) => sameNumber(p, record))) continue;
        const id = await store.insert(db, 'prescription', { ...record, source: 'workbook' });
        saved.push({ ...record, id });
        prescriptions += 1;
      }
      return { medicines: added, prescriptions };
    });
    send(response, 201, counts);
  }

  // For a spreadsheet or guide imported into the wrong person. All of it moves, or none of it.
  async function moveAll({ request, response, user, params }) {
    const from = await ownPerson(pool, fileKey, user, params.id);
    const { to: target } = await readJson(request);
    if (!Number.isInteger(target)) throw new HttpError(400, 'bad_request');
    const to = await ownPerson(pool, fileKey, user, target);
    if (to.id === from.id) throw new HttpError(400, 'bad_request');
    const moved = await transaction(pool, async (db) => {
      // Always in the same order, so two moves in opposite directions cannot wait on each other.
      await db.query('select 1 from person where id = any($1) order by id for update', [[from.id, to.id]]);
      const there = await medicationStore(fileKey, user, to).list(db, 'prescription');
      const incoming = await medicationStore(fileKey, user, from).list(db, 'prescription');
      // The same prescription twice would count its packages twice.
      if (incoming.some((p) => there.some((q) => sameNumber(p, q)))) throw new HttpError(409, 'already_saved');
      return moveMedication(db, fileKey, user, from, to);
    });
    send(response, 200, moved);
  }

  // One transaction with the person locked, so a failure leaves everything in place.
  async function removeAll({ response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    await change(user, person, async (db) => {
      for (const kind of ['visit', 'prescription', 'medicine']) {
        await db.query(`delete from ${kind} where person_id = $1`, [person.id]);
      }
    });
    send(response, 204);
  }

  return [
    ['DELETE', '/api/people/:id/medication', removeAll],
    ['POST', '/api/people/:id/medication/move', moveAll],
    ['POST', '/api/workbook/parse', previewWorkbook],
    ['POST', '/api/people/:id/workbook', saveWorkbook],
    ['PUT', '/api/people/:id/health-number', setHealthNumber],
    ['POST', '/api/people/:id/visits', createVisit],
    ['PATCH', '/api/visits/:id', updateVisit],
    ['DELETE', '/api/visits/:id', removeVisit],
    ['POST', '/api/people/:id/prescriptions', createPrescription],
    ['PATCH', '/api/prescriptions/:id', updatePrescription],
    ['POST', '/api/people/:id/medicines', createMedicine],
    ['PATCH', '/api/medicines/:id', updateMedicine],
    ['DELETE', '/api/medicines/:id', removeMedicine],
    ['GET', '/api/people/:id/medication', read],
    ['POST', '/api/guides/parse', previewGuide],
    ['POST', '/api/people/:id/guides', saveGuide],
    ['GET', '/api/prescriptions/:id/file', guideFile],
    ['DELETE', '/api/prescriptions/:id', removePrescription],
  ];
}
