import { api } from '../api.js';
import { h } from '../dom.js';
import { formatDate, t } from '../i18n.js';

function personForm(person, done) {
  const message = h('p', { class: 'error', role: 'alert' });
  const name = h('input', { value: person?.name ?? '', required: true });
  const birthDate = h('input', { type: 'date', value: person?.birthDate ?? '' });
  const number = h('input', { value: person?.beneficiaryNumber ?? '', inputmode: 'numeric' });
  return h('form', {
    class: 'stack panel',
    onsubmit: async (event) => {
      event.preventDefault();
      const json = { name: name.value, birthDate: birthDate.value || null, beneficiaryNumber: number.value || null };
      try {
        await (person ? api('PATCH', `/people/${person.id}`, { json }) : api('POST', '/people', { json }));
        done();
      } catch (error) {
        message.textContent = t(error.message);
      }
    },
  },
    h('label', {}, t('name'), name),
    h('label', {}, t('birthDate'), birthDate),
    h('label', {}, t('beneficiary'), number),
    h('div', { class: 'row' },
      h('button', { class: 'primary' }, person ? t('save') : t('addPerson')),
      person && h('button', { type: 'button', onclick: done }, t('cancel')),
    ),
    message,
  );
}

export function peopleView({ people, reload, defaultPersonId, setDefaultPerson }) {
  const editor = h('div', {});
  const edit = (person) => editor.replaceChildren(personForm(person, reload));
  const rows = people.map((person) =>
    h('tr', {},
      h('td', {}, person.name, person.id === defaultPersonId && h('span', { class: 'badge' }, t('defaultPerson'))),
      h('td', { 'data-label': t('birthDate') }, person.birthDate ? formatDate(person.birthDate) : ''),
      h('td', { 'data-label': t('beneficiary') }, person.beneficiaryNumber ?? ''),
      h('td', {},
        h('div', { class: 'row' },
          h('button', { onclick: () => edit(person) }, t('edit')),
          person.id !== defaultPersonId &&
            h('button', { onclick: () => setDefaultPerson(person.id) }, t('makeDefault')),
          h('button', {
            class: 'danger',
            onclick: async () => {
              if (!confirm(t('confirmDeletePerson', { name: person.name }))) return;
              await api('DELETE', `/people/${person.id}`);
              reload();
            },
          }, t('delete')),
        ),
      ),
    ),
  );
  edit(null);
  return [
    h('h1', {}, t('people')),
    people.length > 0 &&
      h('div', { class: 'sheet panel' },
        h('table', { class: 'cards' },
          h('thead', {}, h('tr', {}, h('th', {}, t('name')), h('th', {}, t('birthDate')), h('th', {}, t('beneficiary')), h('th', {}))),
          h('tbody', {}, rows),
        ),
      ),
    editor,
  ];
}
