// What an alert email says: how many things are due and since when. It names no person, medicine,
// prescription or code on purpose, because mail is stored by others and read on locked screens.
// Gota holds the details.
import { actions, ptDate } from '../../web/public/js/meds.js';

/** The to-dos that have a date to act on; "count your boxes" is for the screen, not for mail. */
const DUE = ['pharmacy', 'renew', 'expiring'];

const TEXT = {
  pt: {
    subject: (n) => `Gota: ${n} ${n === 1 ? 'assunto' : 'assuntos'} de medicação para ver`,
    pharmacy: 'Ir à farmácia', renew: 'Pedir nova receita', expiring: 'Receitas quase a expirar',
    since: (date) => `desde ${date}`, open: 'Abra o Gota para ver quais são.',
  },
  en: {
    subject: (n) => `Gota: ${n} medication ${n === 1 ? 'matter' : 'matters'} to look at`,
    pharmacy: 'Go to the pharmacy', renew: 'Ask for a new prescription', expiring: 'Prescriptions about to expire',
    since: (date) => `since ${date}`, open: 'Open Gota to see which.',
  },
};

/** `people` is one loadMedication() answer per person. Null when nothing is due: no mail is sent. */
export function digest(people, today, warnDays, language = 'pt') {
  const words = TEXT[language];
  const due = people.flatMap((data) => actions(data, today, warnDays))
    .filter((action) => DUE.includes(action.type) && action.date <= today);
  if (due.length === 0) return null;
  const lines = DUE.flatMap((type) => {
    const of = due.filter((action) => action.type === type);
    if (of.length === 0) return [];
    const first = of.map((action) => action.date).sort()[0];
    return [`- ${words[type]}: ${of.length} (${words.since(ptDate(first))})`];
  });
  return { subject: words.subject(due.length), text: `${lines.join('\n')}\n\n${words.open}\n` };
}
