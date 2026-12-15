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
