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
  return next;
}
