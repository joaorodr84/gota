import { api } from '../api.js';
import { h } from '../dom.js';
import { formatDate, formatNumber, language, t } from '../i18n.js';
import { LABS } from '../model.js';
import { CATALOG } from '../../shared/catalog.js';

const NEW = 'new';

/** One dropped file: read it, show what was found, then save it for a person. */
function fileCard(file, context) {
  const card = h('section', { class: 'panel' }, h('h2', {}, file.name), h('p', { class: 'muted' }, t('reading')));

  const show = (report) => {
    const message = h('p', { role: 'status' });
    const { patient } = report;
    const select = h('select', { onchange: () => update() },
      h('option', { value: '' }, t('choosePerson')),
      context.people.map((p) => h('option', { value: p.id }, p.name)),
      patient.name && !report.suggestedPersonId && h('option', { value: NEW }, t('newPerson', { name: patient.name })),
    );
    select.value = report.suggestedPersonId ?? (patient.name ? NEW : '');
    const button = h('button', { class: 'primary' }, report.warnings.length ? t('saveAnyway') : t('saveReport'));
    function update() {
      const already = report.savedFor.includes(Number(select.value));
      button.disabled = !select.value || already;
      message.textContent = already ? t('alreadySaved') : '';
    }

    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const personId = select.value === NEW ? await context.createPerson(patient) : Number(select.value);
        const query = report.warnings.length ? '?acceptWarnings=1' : '';
        await api('POST', `/people/${personId}/reports${query}`, { file });
        context.saved(personId);
        message.className = 'ok';
        message.textContent = t('saved');
        select.disabled = true;
      } catch (error) {
        message.className = 'error';
        message.textContent = t(error.message === 'already_saved' ? 'alreadySaved' : error.message);
        button.disabled = false;
      }
    });

    // replaceChildren would write "false" on the page for a skipped part.
    const parts = [
      h('h2', {}, `${LABS[report.lab]}: ${file.name}`),
      h('p', {}, t('found', { count: report.results.length, date: report.collectedOn ? formatDate(report.collectedOn) : '?' })),
      report.warnings.length > 0 &&
        h('div', {}, h('p', { class: 'error' }, t('hasWarnings')),
          h('ul', { class: 'warnings' }, report.warnings.map((w) => h('li', {}, w)))),
      h('details', {},
        h('summary', {}, t('check')),
        h('table', {}, h('tbody', {}, report.results.map((r) =>
          h('tr', {},
            h('td', {}, CATALOG[r.test][language]),
            h('td', { class: 'value' }, `${r.comparator ?? ''}${typeof r.value === 'number' ? formatNumber(r.value) : r.value} ${r.unit ?? ''}`),
          ),
        ))),
      ),
      h('div', { class: 'row' }, h('label', {}, t('person'), select), button),
      message,
    ];
    card.replaceChildren(...parts.filter(Boolean));
    update();
  };

  api('POST', '/parse', { file }).then(show).catch((error) => {
    card.replaceChildren(h('h2', {}, file.name), h('p', { class: 'error', role: 'alert' }, t(error.message)));
  });
  return card;
}

export function addView({ people, selectPerson, refreshPeople }) {
  const cards = h('div', {});
  // Several files of one new person must create that person once.
  const creating = new Map();
  const context = {
    people,
    saved: selectPerson,
    async createPerson(patient) {
      const key = patient.beneficiaryNumber ?? patient.name;
      if (!creating.has(key)) {
        creating.set(key, api('POST', '/people', { json: patient }).then(async (person) => {
          await refreshPeople();
          return person.id;
        }));
      }
      return creating.get(key);
    },
  };
  const take = (files) => cards.prepend(...[...files].map((file) => fileCard(file, context)));
  const input = h('input', { type: 'file', accept: 'application/pdf', multiple: true, hidden: true, onchange: () => { take(input.files); input.value = ''; } });
  const zone = h('div', {
    class: 'drop',
    ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); },
    ondragleave: () => zone.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); zone.classList.remove('over'); take(e.dataTransfer.files); },
  },
    h('p', {}, t('dropHere')),
    h('button', { class: 'primary', onclick: () => input.click() }, t('chooseFiles')),
    input,
  );
  return [h('h1', {}, t('addReports')), h('p', { class: 'muted' }, t('labsRead')), zone, cards];
}
