// The medication page: one tab per thing to do with a person's medicines.
import { api } from '../api.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { importTab } from './med/import.js';
import { medicinesTab } from './med/medicines.js';
import { orderTab } from './med/order.js';
import { prescriptionsTab } from './med/prescriptions.js';
import { medicationTableTab } from './med/table.js';
import { todoTab } from './med/todo.js';
import { visitsTab } from './med/visits.js';

const TABS = { todo: todoTab, order: orderTab, medicines: medicinesTab, prescriptions: prescriptionsTab, visits: visitsTab, table: medicationTableTab, import: importTab };

export async function medicationView(ctx) {
  const { person, tab } = ctx;
  if (!person) return [h('h1', {}, t('medication')), h('p', {}, t('noPeopleYet'))];
  const name = tab in TABS ? tab : Object.keys(TABS)[0];
  const data = await api('GET', `/people/${person.id}/medication`);
  return [
    h('h1', {}, t('medication')),
    h('p', { class: 'muted' }, person.name),
    h('nav', { class: 'tabs', 'aria-label': t('medication') }, Object.keys(TABS).map((key) =>
      h('a', { href: `#/medication/${key}`, 'aria-current': key === name ? 'page' : null }, t(`tab_${key}`)))),
    await TABS[name]({ ...ctx, data }),
  ];
}
