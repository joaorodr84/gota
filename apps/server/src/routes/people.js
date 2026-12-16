import { transaction } from '../db.js';
import { HttpError, readJson, send } from '../http.js';
import { createPerson, getPerson, listPeople, updatePerson } from '../person-store.js';

/** The only way to reach a person: someone else's id is answered like a missing one. */
export async function ownPerson(db, key, user, id) {
  const person = await getPerson(db, key, user.id, id);
  if (!person) throw new HttpError(404, 'not_found');
  return person;
}

const isDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

function validPerson(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const birthDate = body.birthDate || null;
  const beneficiaryNumber = body.beneficiaryNumber ? String(body.beneficiaryNumber).trim() : null;
  if (!name || name.length > 200) throw new HttpError(400, 'name_required');
  if (birthDate && !isDate(birthDate)) throw new HttpError(400, 'bad_date');
  if (beneficiaryNumber && beneficiaryNumber.length > 40) throw new HttpError(400, 'bad_request');
  return [name, birthDate, beneficiaryNumber];
}

function validChoice(choice) {
  const source = (value) => typeof value === 'string' && /^(report|lab:[a-z]+|range:\d+)$/.test(value);
  const tests = Object.entries(choice?.tests ?? {});
  if (!source(choice?.default) || tests.length > 200 || !tests.every(([k, v]) => /^[a-z_]+$/.test(k) && source(v))) {
    throw new HttpError(400, 'bad_request');
  }
  return { default: choice.default, tests: Object.fromEntries(tests) };
}

export function peopleRoutes({ pool, fileKey }) {
  async function list({ response, user }) {
    send(response, 200, await listPeople(pool, fileKey, user.id));
  }

  async function create({ request, response, user }) {
    const [name, birthDate, beneficiaryNumber] = validPerson(await readJson(request));
    const id = await transaction(pool, (db) => createPerson(db, fileKey, user.id, { name, birthDate, beneficiaryNumber }));
    send(response, 201, await ownPerson(pool, fileKey, user, id));
  }

  async function update({ request, response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    const body = await readJson(request);
    const [name, birthDate, beneficiaryNumber] = validPerson({ ...person, ...body });
    const choice = body.referenceChoice ? validChoice(body.referenceChoice) : person.referenceChoice;
    await updatePerson(pool, fileKey, user.id, person.id, { name, birthDate, beneficiaryNumber }, choice);
    send(response, 200, await ownPerson(pool, fileKey, user, person.id));
  }

  async function remove({ response, user, params }) {
    const person = await ownPerson(pool, fileKey, user, params.id);
    await pool.query('delete from person where id = $1', [person.id]);
    send(response, 204);
  }

  return [
    ['GET', '/api/people', list],
    ['POST', '/api/people', create],
    ['PATCH', '/api/people/:id', update],
    ['DELETE', '/api/people/:id', remove],
  ];
}
