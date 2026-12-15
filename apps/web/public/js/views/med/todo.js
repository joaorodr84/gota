import { h } from '../../dom.js';
import { formatDate, formatNumber, t } from '../../i18n.js';
import { actions, localToday, title } from '../../meds.js';

/** The numbers a date was worked out from: every date is an estimate, so they are always shown. */
export function workedOut({ medicine, forecast }) {
  const { home, rate, left, spare } = forecast;
  return [
    home !== null && t('atHomeNow', { units: formatNumber(Math.floor(home * 100) / 100), date: formatDate(medicine.atHome.on) }),
    rate > 0 && t('unitsADay', { units: formatNumber(rate) }),
    t('leftCount', { count: left }),
    ...spare.map((s) => t('spare', { count: s.packages, date: formatDate(s.validUntil) })),
  ].filter(Boolean).join(' · ');
}

const what = (action) => t(`do_${action.type}`, {
  name: title(action.medicine),
  until: action.until ? formatDate(action.until) : '',
  count: action.packages,
});

export function todoTab(ctx) {
  const today = localToday();
  const list = actions(ctx.data, today, ctx.warnDays);
  if (ctx.data.medicines.length === 0) return [h('p', {}, t('noMedicines'))];
  if (list.length === 0) return [h('p', {}, t('nothingToDo'))];
  const section = (heading, entries) => entries.length > 0 && [
    h('h2', {}, t(heading)),
    h('ul', { class: 'lines' }, entries.map((action) => h('li', {},
      h('div', {}, what(action), h('div', { class: 'muted' }, workedOut(action))),
      h('div', { class: action.date <= today ? 'when due' : 'when' }, action.date <= today ? t('now') : formatDate(action.date)),
    ))),
  ];
  return [
    section('doNow', list.filter((a) => a.date <= today)),
    section('doLater', list.filter((a) => a.date > today)),
    h('p', { class: 'muted' }, t('estimates', { days: ctx.warnDays })),
  ];
}
