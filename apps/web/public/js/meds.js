// Everything worked out from medication records: no DOM, so all of it can be tested.
// The method is in docs/medication.md.

export const SLOTS = ['breakfast', 'lunch', 'snack', 'dinner', 'bedtime'];
const DAYS_IN_MONTH = 365.25 / 12;

/** Units used on an average day. Zero means it cannot be forecast (as needed, or nothing set). */
export function perDay(schedule) {
  if (schedule.kind === 'daily') return SLOTS.reduce((sum, slot) => sum + (schedule[slot] ?? 0), 0);
  if (schedule.kind === 'weekly') return schedule.amount / 7;
  if (schedule.kind === 'monthly') return schedule.amount / DAYS_IN_MONTH;
  return 0;
}

/**
 * The schedule for a medicine the workbook gave no time of day for, from what was chosen when it was
 * previewed (GOTA-58). "As needed" stays the default; a weekly or monthly one needs an amount, or
 * it could not be forecast, and null says so.
 */
export function askedSchedule(kind, amount) {
  if (kind === 'needed') return { kind: 'needed', amount: 0 };
  if (kind !== 'weekly' && kind !== 'monthly') return null;
  return Number.isFinite(amount) && amount > 0 ? { kind, amount } : null;
}

/** A number of units as it is written on a medication table: 0.5 is "1/2", 1.5 is "1 1/2". */
export function dose(units) {
  const whole = Math.floor(units);
  const rest = Math.round((units - whole) * 100) / 100;
  const fraction = { 0: '', 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' }[rest];
  if (fraction === undefined) return String(Math.round(units * 100) / 100).replace('.', ',');
  return [whole || (fraction ? '' : '0'), fraction].filter((part) => part !== '').join(' ');
}

export const title = (medicine) => [medicine.name, medicine.strength].filter(Boolean).join(' ');

/** Items of saved prescriptions that are this medicine, the one expiring first first. */
export const itemsOf = (prescriptions, medicineId) =>
  prescriptions
    .flatMap((prescription) => prescription.items
      .filter((item) => item.medicineId === medicineId)
      .map((item) => ({ prescription, item })))
    .sort((a, b) => a.item.validUntil.localeCompare(b.item.validUntil));

/** Packages of one prescription line collected on the visits Gota knows about. */
export const collected = (visits, prescriptionId, itemId) =>
  visits
    .flatMap((visit) => visit.items)
    .filter((line) => line.prescriptionId === prescriptionId && line.itemId === itemId)
    .reduce((sum, line) => sum + line.packages, 0);

export const packagesLeft = (visits, prescriptionId, item) =>
  Math.max(0, item.packages - item.collectedBefore - collected(visits, prescriptionId, item.id));

/** A prescription can still be used on the last day of its validity. */
export const isExpired = (item, today) => item.validUntil < today;

export const localToday = () => new Date().toLocaleDateString('sv');

/** Every prescription line that can still be collected, the one expiring first first. */
export const openLines = (data, today) =>
  data.prescriptions
    .flatMap((prescription) => prescription.items.map((item) => ({
      prescription, item, left: packagesLeft(data.visits, prescription.id, item),
    })))
    .filter((line) => line.left > 0 && !isExpired(line.item, today))
    .sort((a, b) => a.item.validUntil.localeCompare(b.item.validUntil));

const DAY = 86_400_000;
const at = (iso) => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso, days) => new Date(at(iso) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((at(to) - at(from)) / DAY);

/** Units in one package of this line: what its guide said, else what the medicine says. */
const packageSize = (medicine, item) => item.units ?? medicine.unitsPerPackage ?? null;

/**
 * Units at home today: the last count, less what was taken since, plus what visits brought home
 * after it. Null when nothing was counted, or a collected package has no known size.
 */
export function unitsAtHome(data, medicine, today) {
  if (!medicine.atHome) return null;
  const rate = perDay(medicine.schedule);
  const { units, on, recordedAt } = medicine.atHome;
  // A visit on the day of the count is added only if it was written down after it.
  const later = data.visits
    .filter((v) => v.date > on || (v.date === on && v.recordedAt > recordedAt))
    .sort((a, b) => a.date.localeCompare(b.date));
  let stock = units;
  let day = on;
  const eat = (until) => {
    stock = Math.max(0, stock - rate * Math.max(0, daysBetween(day, until)));
    day = until;
  };
  for (const visit of later) {
    for (const line of visit.items) {
      const item = data.prescriptions.find((p) => p.id === line.prescriptionId)?.items.find((i) => i.id === line.itemId);
      if (item?.medicineId !== medicine.id) continue;
      const size = packageSize(medicine, item);
      if (size === null) return null;
      eat(visit.date);
      stock += line.packages * size;
    }
  }
  eat(today);
  return stock;
}

/**
 * How long one medicine lasts. `homeUntil` is when what is at home runs out; `runOut` adds the
 * packages that will be needed before their prescription expires, taking the soonest to expire
 * first. Packages not needed by then are `spare`: they are lost unless collected early. Leaving
 * them out errs early, which is the safe side.
 */
export function forecast(data, medicine, today) {
  const rate = perDay(medicine.schedule);
  const lines = openLines(data, today).filter((line) => line.item.medicineId === medicine.id);
  const left = lines.reduce((sum, line) => sum + line.left, 0);
  const home = unitsAtHome(data, medicine, today);
  const base = { rate, lines, left, home };
  if (rate === 0 || home === null) return { ...base, homeUntil: null, runOut: null, spare: [] };

  const until = (units) => addDays(today, Math.floor(units / rate + 1e-9));
  let cover = home;
  const spare = [];
  for (const line of lines) {
    const size = packageSize(medicine, line.item);
    if (size === null) return { ...base, homeUntil: until(home), runOut: null, spare: [], sizeMissing: true };
    let unused = 0;
    for (let i = 0; i < line.left; i += 1) {
      if (until(cover) <= line.item.validUntil) cover += size;
      else unused += 1;
    }
    if (unused > 0) spare.push({ packages: unused, validUntil: line.item.validUntil });
  }
  const usable = left - spare.reduce((sum, s) => sum + s.packages, 0);
  return { ...base, homeUntil: until(home), runOut: until(cover), usable, spare };
}

/**
 * What needs doing for one person, soonest first. `date` is the day to act: the run-out or expiry
 * date less the days of warning.
 */
export function actions(data, today, warnDays) {
  const list = [];
  for (const medicine of data.medicines.filter((m) => m.inUse)) {
    const f = forecast(data, medicine, today);
    const add = (type, date, more = {}) => list.push({ type, date, medicine, forecast: f, ...more });
    if (f.rate > 0 && f.home === null) add('count', today);
    else if (f.sizeMissing) add('size', today);
    else if (f.rate > 0) {
      if (f.usable > 0) add('pharmacy', addDays(f.homeUntil, -warnDays), { until: f.homeUntil });
      add('renew', addDays(f.runOut, -warnDays), { until: f.runOut });
    }
    for (const line of f.lines) {
      if (daysBetween(today, line.item.validUntil) <= warnDays) {
        add('expiring', today, { until: line.item.validUntil, packages: line.left });
      }
    }
  }
  return list.sort((a, b) => a.date.localeCompare(b.date) || title(a.medicine).localeCompare(title(b.medicine)));
}

/** 15/01/2030: how dates are written in the Portuguese texts. */
export const ptDate = (iso) => iso.split('-').reverse().join('/');

/**
 * Shares the packages wanted of each medicine among its prescriptions, the one expiring first
 * first. `wanted` maps a medicine id to a number of packages.
 */
export function pharmacyRequest(data, wanted, today, maxMonths) {
  const groups = new Map();
  const warnings = [];
  const open = openLines(data, today);
  for (const medicine of data.medicines) {
    const asked = wanted.get(medicine.id) ?? 0;
    if (asked === 0) continue;
    let missing = asked;
    let size = null;
    for (const line of open.filter((l) => l.item.medicineId === medicine.id)) {
      const count = Math.min(missing, line.left);
      if (count === 0) break;
      missing -= count;
      size ??= packageSize(medicine, line.item);
      const group = groups.get(line.prescription.id) ?? { prescription: line.prescription, lines: [] };
      const brand = line.item.brand ?? medicine.brand;
      group.lines.push({ count, label: brand ? `${title(medicine)} (${brand})` : title(medicine) });
      groups.set(line.prescription.id, group);
    }
    if (missing > 0) warnings.push({ type: 'short', medicine, count: missing });
    const rate = perDay(medicine.schedule);
    if (rate > 0 && size !== null && (asked * size) / rate > maxMonths * DAYS_IN_MONTH) {
      warnings.push({ type: 'over', medicine, months: maxMonths });
    }
  }
  return { groups: [...groups.values()], warnings };
}

/** The text to paste into an email to the pharmacy, in Portuguese. Format in docs/medication.md. */
export const pharmacyText = (groups, personName) =>
  groups
    .map(({ prescription: p, lines }) => [
      [personName, ptDate(p.issuedOn), p.doctor, p.reason].filter(Boolean).join(' - '),
      p.number && `Número de receita: ${p.number}`,
      p.accessCode && `Código de acesso e dispensa: ${p.accessCode}`,
      p.optionCode && `Código de direito de opção: ${p.optionCode}`,
      ...lines.map((line) => `- ${line.count}x ${line.label}`),
    ].filter(Boolean).join('\n'))
    .join('\n\n');

/** The doctor on the latest prescription that had this medicine, or '' when none says. */
export const doctorOf = (data, medicineId) =>
  [...data.prescriptions]
    .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn))
    .find((p) => p.doctor && p.items.some((item) => item.medicineId === medicineId))?.doctor ?? '';

/** Medicines whose prescribed packages run out within the days of warning, or are already out. */
export const needsRenewal = (data, today, warnDays) =>
  actions(data, today, warnDays)
    .filter((a) => a.type === 'renew' && a.date <= today)
    .map((a) => a.medicine.id);

/** One text per doctor, in Portuguese, asking for a new prescription. No doses or stock. */
export function renewalTexts(data, medicineIds, personName) {
  const byDoctor = new Map();
  for (const medicine of data.medicines.filter((m) => medicineIds.includes(m.id))) {
    const doctor = doctorOf(data, medicine.id);
    byDoctor.set(doctor, [...(byDoctor.get(doctor) ?? []), medicine]);
  }
  return [...byDoctor].map(([doctor, medicines]) => ({
    doctor,
    text: [
      'Bom dia,',
      '',
      `Venho pedir a renovação da receita de ${personName}:`,
      ...medicines.map((m) => `- ${title(m)}${m.brand ? ` (${m.brand})` : ''}`),
      '',
      'Muito obrigado.',
    ].join('\n'),
  }));
}

/** When medicines started, stopped or had their dose changed, oldest first. Dates only. */
export const medicationEvents = (medicines) =>
  medicines
    .flatMap((m) => [
      m.startedOn && { date: m.startedOn, kind: 'started', name: title(m) },
      m.stoppedOn && { date: m.stoppedOn, kind: 'stopped', name: title(m) },
      // The day it was first written down is not a change of dose.
      ...(m.changes ?? []).filter((d) => d !== m.startedOn && d !== m.stoppedOn).map((date) => ({ date, kind: 'changed', name: title(m) })),
    ])
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
