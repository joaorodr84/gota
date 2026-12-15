// Checks what the browser sends before it is sealed. Anything unexpected is refused.
import { HttpError } from './http.js';

export const SLOTS = ['breakfast', 'lunch', 'snack', 'dinner', 'bedtime'];
const KINDS = ['daily', 'weekly', 'monthly', 'needed'];

const bad = (code = 'bad_request') => new HttpError(400, code);

export const today = () => new Date().toLocaleDateString('sv');

export const isDate = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export function text(value, max = 200) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > max) throw bad();
  return value.trim();
}

export function amount(value, { max = 100_000, optional = false, whole = false } = {}) {
  if (optional && (value === undefined || value === null || value === '')) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) throw bad('bad_number');
  if (whole && !Number.isInteger(value)) throw bad('bad_number');
  return value;
}

export function date(value, { optional = false } = {}) {
  if (optional && !value) return null;
  if (!isDate(value)) throw bad('bad_date');
  return value;
}

function schedule(value) {
  if (!KINDS.includes(value?.kind)) throw bad();
  if (value.kind === 'daily') {
    return { kind: 'daily', ...Object.fromEntries(SLOTS.map((slot) => [slot, amount(value[slot] ?? 0, { max: 100 })])) };
  }
  if (value.kind === 'needed') return { kind: 'needed', amount: amount(value.amount ?? 0, { max: 100 }) };
  return { kind: value.kind, amount: amount(value.amount ?? 0, { max: 1000 }) };
}

export const unitsPerDose = (s) => (s.kind === 'daily' ? SLOTS.reduce((sum, slot) => sum + s[slot], 0) : s.amount);

/**
 * A medicine as stored. `before` is the saved one when it is being changed: it says when the
 * units at home were counted and when the schedule changed, which the browser may not rewrite.
 */
export function medicine(body, before = null, now = new Date()) {
  const name = text(body.name);
  if (!name) throw bad('name_required');
  const next = {
    name,
    brand: text(body.brand),
    strength: text(body.strength, 60),
    form: text(body.form, 100),
    unitsPerPackage: amount(body.unitsPerPackage, { optional: true }),
    purpose: text(body.purpose),
    notes: text(body.notes, 1000),
    inUse: body.inUse !== false,
    schedule: schedule(body.schedule),
    startedOn: date(body.startedOn, { optional: true }),
    stoppedOn: date(body.stoppedOn, { optional: true }),
  };
  // An as-needed medicine may have no usual amount; the others cannot be counted without one.
  if (next.inUse && next.schedule.kind !== 'needed' && unitsPerDose(next.schedule) === 0) throw bad('schedule_empty');

  const day = now.toLocaleDateString('sv');
  const units = amount(body.unitsAtHome, { optional: true });
  // A count keeps its date until a different number is written, or the user says it was counted again.
  const same = before?.atHome && before.atHome.units === units && body.recounted !== true;
  next.atHome = units === null ? null : same ? before.atHome : { units, on: day, recordedAt: now.toISOString() };

  const changed = before && JSON.stringify(before.schedule) !== JSON.stringify(next.schedule);
  next.changes = [...(before?.changes ?? []), ...(changed && !before.changes?.includes(day) ? [day] : [])];
  if (before?.inUse && !next.inUse && !next.stoppedOn) next.stoppedOn = day;
  if (next.inUse) next.stoppedOn = null;
  // The day what the medication table shows last changed. Counting units does not touch it.
  const shown = (m) => JSON.stringify([m.name, m.brand, m.strength, m.notes, m.inUse, m.schedule]);
  next.updatedOn = before && shown(before) === shown(next) ? before.updatedOn : day;
  return next;
}

/**
 * A prescription as stored. Items keep their ids, so visits still point at them, and whatever a
 * guide said about them that the form does not show.
 */
export function prescription(body, newId, before = null) {
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 40) throw bad('no_items');
  const known = new Map((before?.items ?? []).map((item) => [item.id, item]));
  const items = body.items.map((item) => {
    const old = known.get(item?.id);
    const description = text(item?.description, 500);
    if (!description) throw bad('name_required');
    const packages = amount(item.packages, { max: 999, whole: true });
    const collectedBefore = amount(item.collectedBefore ?? 0, { max: 999, whole: true });
    if (collectedBefore > packages) throw bad('bad_number');
    const medicineId = item.medicineId ?? null;
    if (medicineId !== null && !Number.isSafeInteger(medicineId)) throw bad();
    return { ...old, id: old?.id ?? newId(), medicineId, description, packages, collectedBefore, validUntil: date(item.validUntil) };
  });
  if (new Set(items.map((item) => item.id)).size !== items.length) throw bad();
  return {
    source: before?.source ?? 'typed',
    number: text(body.number, 40),
    issuedOn: date(body.issuedOn),
    doctor: text(body.doctor),
    reason: text(body.reason),
    accessCode: text(body.accessCode, 12),
    optionCode: text(body.optionCode, 12),
    items,
  };
}

/** A pharmacy visit: the day, and how many packages of which prescription lines came home. */
export function visit(body, now = new Date(), before = null) {
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) throw bad('no_items');
  const items = body.items.map((line) => {
    const packages = amount(line?.packages, { max: 999, whole: true });
    if (!Number.isSafeInteger(line.prescriptionId) || typeof line.itemId !== 'string' || packages === 0) throw bad();
    return { prescriptionId: line.prescriptionId, itemId: line.itemId, packages };
  });
  const day = date(body.date);
  if (day > now.toLocaleDateString('sv')) throw bad('future_date');
  // Kept from the first save: it says whether units at home were counted before or after.
  return { date: day, recordedAt: before?.recordedAt ?? now.toISOString(), items };
}
