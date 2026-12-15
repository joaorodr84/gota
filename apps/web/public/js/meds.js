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
