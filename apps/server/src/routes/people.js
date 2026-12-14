import { HttpError, readJson, send } from '../http.js';

const PERSON = `id, name, birth_date as "birthDate", beneficiary_number as "beneficiaryNumber",
  reference_choice as "referenceChoice"`;

/** The only way to reach a person: someone else's id is answered like a missing one. */
export async function ownPerson(db, user, id) {
  const { rows } = await db.query(`select ${PERSON} from person where id = $1 and user_id = $2`, [
    Number(id),
    user.id,
  ]);
  if (!rows[0]) throw new HttpError(404, 'not_found');
  return rows[0];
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

export function peopleRoutes({ pool }) {
  async function list({ response, user }) {
    const { rows } = await pool.query(`select ${PERSON} from person where user_id = $1 order by name, id`, [user.id]);
    send(response, 200, rows);
  }

  async function create({ request, response, user }) {
    const values = validPerson(await readJson(request));
    const { rows } = await pool.query(
      `insert into person (user_id, name, birth_date, beneficiary_number) values ($1, $2, $3, $4)
       returning ${PERSON}`,
      [user.id, ...values],
    );
    send(response, 201, rows[0]);
  }

  async function update({ request, response, user, params }) {
    const person = await ownPerson(pool, user, params.id);
    const body = await readJson(request);
    const values = validPerson({ ...person, ...body });
    const choice = body.referenceChoice ? validChoice(body.referenceChoice) : person.referenceChoice;
    const { rows } = await pool.query(
      `update person set name = $1, birth_date = $2, beneficiary_number = $3, reference_choice = $4
       where id = $5 returning ${PERSON}`,
      [...values, choice, person.id],
    );
    send(response, 200, rows[0]);
  }

  async function remove({ response, user, params }) {
    const person = await ownPerson(pool, user, params.id);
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
