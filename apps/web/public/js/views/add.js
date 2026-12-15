import { api } from '../api.js';
import { NEW, choiceFor, groupReports, patientOf, statusOf } from '../batch.js';
import { h } from '../dom.js';
import { formatDate, formatNumber, language, t } from '../i18n.js';
import { LABS } from '../model.js';
import { CATALOG } from '../../shared/catalog.js';
import { importPanel } from './import.js';
import { scanPanel } from './scan.js';

const MARKS = { ready: '✓', saved: '✓', already: '–', warnings: '!', noDate: '!' };

const readTable = (item) =>
  h('details', { open: item.open, ontoggle: (e) => (item.open = e.target.open) },
    h('summary', {}, t('check')),
    h('table', {}, h('tbody', {}, item.report.results.map((r) =>
      h('tr', {},
        h('td', {}, CATALOG[r.test][language]),
        h('td', { class: 'value' }, `${r.comparator ?? ''}${typeof r.value === 'number' ? formatNumber(r.value) : r.value} ${r.unit ?? ''}`),
      ),
    ))),
  );

/** Dropped files are read, listed under the person they belong to, then saved together. */
export function addView({ people, selectPerson, refreshPeople }) {
  const items = [];
  // Grows when a person is created here, so later files find them.
  const known = [...people];
  const list = h('div', {});
  // Data files stand apart: each holds one person and is checked and saved on its own.
  const imports = h('div', {});
  // One save at a time, which is also what makes a new person be created only once.
  let busy = false;

  async function save(group, chosen) {
    busy = true;
    let personId = choiceFor(group, known);
    draw();
    try {
      if (personId === NEW) {
        const person = await api('POST', '/people', { json: patientOf(group) });
        known.push(person);
        personId = person.id;
        for (const item of group) item.choice = personId;
        await refreshPeople();
      }
      for (const item of chosen) {
        item.error = null;
        try {
          const query = item.report.warnings.length ? '?acceptWarnings=1' : '';
          await api('POST', `/people/${personId}/reports${query}`, { file: item.file });
          item.savedTo = personId;
          selectPerson(personId);
        } catch (error) {
          if (error.message === 'already_saved') item.alreadyFor = personId;
          else item.error = error.message;
        }
        draw();
      }
    } catch (error) {
      for (const item of chosen) item.error = error.message;
    }
    busy = false;
    draw();
  }

  function reportRow(group, item, choice) {
    const { report } = item;
    const status = statusOf(item, choice);
    return h('div', { class: 'report' },
      h('p', {},
        h('strong', {}, `${MARKS[status]} ${LABS[report.lab]}`), ' · ',
        t('found', { count: report.results.length, date: report.collectedOn ? formatDate(report.collectedOn) : '?' }),
        h('span', { class: 'muted' }, ` · ${item.file.name}`),
      ),
      status === 'saved' && h('p', { class: 'ok', role: 'status' }, t('saved')),
      status === 'already' && h('p', { class: 'muted' }, t('alreadySaved')),
      status === 'noDate' && h('p', { class: 'error' }, t('no_date')),
      status === 'warnings' && h('div', {},
        h('p', { class: 'error' }, t('hasWarnings')),
        h('ul', { class: 'warnings' }, report.warnings.map((w) => h('li', {}, w)))),
      item.error && h('p', { class: 'error', role: 'alert' }, t(item.error)),
      readTable(item),
      status === 'warnings' &&
        h('button', { disabled: busy || !choice, onclick: () => save(group, [item]) }, t('saveAnyway')),
    );
  }

  function groupPanel(group) {
    const patient = patientOf(group);
    const choice = choiceFor(group, known);
    const locked = busy || group.some((i) => i.savedTo);
    const select = h('select', {
      disabled: locked,
      onchange: () => {
        for (const item of group) item.choice = select.value === NEW || !select.value ? select.value : Number(select.value);
        draw();
      },
    },
      h('option', { value: '' }, t('choosePerson')),
      known.map((p) => h('option', { value: p.id }, p.name)),
      patient.name && (choice === NEW || (!locked && !group.some((i) => i.report.suggestedPersonId))) &&
        h('option', { value: NEW }, t('newPerson', { name: patient.name })),
    );
    select.value = choice;
    const ready = group.filter((i) => statusOf(i, choice) === 'ready');
    const reading = items.some((i) => !i.report && !i.unread);
    return h('section', { class: 'panel' },
      h('h2', {}, patient.name ?? t('unknownPatient')),
      h('label', {}, t('person'), select),
      group.map((item) => reportRow(group, item, choice)),
      // Waits for every file, so a late one is not left out of "all".
      ready.length > 0 &&
        h('button', { class: 'primary', disabled: busy || reading || !choice, onclick: () => save(group, ready) },
          ready.length === 1 ? t('saveReport') : t('saveReports', { count: ready.length })),
    );
  }

  function draw() {
    const unparsed = items.filter((i) => !i.report).map((item) =>
      h('section', { class: 'panel' },
        h('h2', {}, item.file.name),
        item.unread ? h('p', { class: 'error', role: 'alert' }, t(item.unread)) : h('p', { class: 'muted' }, t('reading')),
        item.unread === 'scanned_pdf' && h('button', { class: 'primary', onclick: () => readScan(item) }, t('readScan')),
      ));
    list.replaceChildren(...unparsed, ...groupReports(items.filter((i) => i.report)).map(groupPanel));
  }

  // The scan gets its own panel, which outlives the list being redrawn.
  function readScan(item) {
    items.splice(items.indexOf(item), 1);
    imports.append(scanPanel(item.file, { known, selectPerson, refreshPeople }));
    draw();
  }

  function take(files) {
    for (const file of files) {
      if (/\.json$/i.test(file.name)) {
        imports.append(importPanel(file, { known, selectPerson, refreshPeople }));
        continue;
      }
      const item = { file };
      items.push(item);
      api('POST', '/parse', { file })
        .then((report) => (item.report = report))
        .catch((error) => (item.unread = error.message))
        .then(draw);
    }
    draw();
  }

  const input = h('input', { type: 'file', accept: 'application/pdf,.json', multiple: true, hidden: true, onchange: () => { take(input.files); input.value = ''; } });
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
  return [h('h1', {}, t('addReports')), h('p', { class: 'muted' }, t('labsRead')), zone, imports, list];
}
