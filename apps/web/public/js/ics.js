// The forecast dates as a calendar file (RFC 5545). A calendar is often shared and synced, so a
// medicine is named only when the user asks for it.
import { addDays, title } from './meds.js';

const escape = (text) => text.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const compact = (iso) => iso.replaceAll('-', '');

/** Lines longer than 75 bytes are continued on the next one, after a space. */
function fold(line) {
  const encoder = new TextEncoder();
  const parts = [''];
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 74) {
      parts.push('');
      size = 0;
    }
    parts[parts.length - 1] += char;
    size += bytes;
  }
  return parts.join('\r\n ');
}

/** Actions that are dates to remember. Counting units is for today, not for a calendar. */
const REMINDERS = ['pharmacy', 'renew', 'expiring'];

/**
 * One all-day entry per day and kind of action. `summary(type)` words it in the user's language.
 * A date already past is put on today, so it is still seen.
 */
export function calendar({ actions, person, today, stamp, names, summary }) {
  const events = new Map();
  for (const action of actions.filter((a) => REMINDERS.includes(a.type))) {
    const day = action.type === 'expiring' ? action.until : action.date < today ? today : action.date;
    const key = `${day}-${action.type}`;
    const event = events.get(key) ?? { day, type: action.type, medicines: new Set() };
    event.medicines.add(title(action.medicine));
    events.set(key, event);
  }
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gota//Medication//EN', 'CALSCALE:GREGORIAN'];
  for (const [key, { day, type, medicines }] of [...events].sort()) {
    const named = names ? `: ${[...medicines].join(', ')}` : '';
    lines.push(
      'BEGIN:VEVENT',
      // The same day and kind keeps its id, so importing again updates instead of doubling.
      `UID:${person.id}-${key}@gota`,
      `DTSTAMP:${compact(stamp.slice(0, 10))}T${stamp.slice(11, 19).replaceAll(':', '')}Z`,
      `DTSTART;VALUE=DATE:${compact(day)}`,
      `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`,
      `SUMMARY:${escape(`Gota: ${summary(type)}${named} (${person.name})`)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Gota', 'TRIGGER:PT9H', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return { count: events.size, text: `${lines.map(fold).join('\r\n')}\r\n` };
}
