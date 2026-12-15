// A report data file: everything in it is shown, and saved only once the user says they checked it.
import { api } from '../api.js';
import { NEW, samePatient } from '../batch.js';
import { h, replaceWith } from '../dom.js';
import { formatDate, formatNumber, language, t } from '../i18n.js';
import { LABS } from '../model.js';
import { limitText } from './results.js';
import { CATALOG } from '../../shared/catalog.js';
import { flagFor } from '../../shared/engine.js';

function resultRow(r) {
  const flag = flagFor(r.value, r.comparator, r.reference);
  const out = flag === 'high' || flag === 'low';
  return h('tr', {},
    h('td', {}, CATALOG[r.test][language]),
    h('td', { class: out ? 'value is-out' : 'value' },
      `${r.comparator ?? ''}${typeof r.value === 'number' ? formatNumber(r.value) : r.value} ${r.unit ?? ''}`,
      out && h('span', { class: 'flag' }, flag === 'high' ? '▲' : '▼')),
    h('td', { class: 'muted' }, `${r.printed.value} ${r.printed.unit ?? ''}`),
    h('td', {}, r.reference && limitText(r.reference)),
  );
}

// Also draws an entry of earlier values, which has no number, source or notes.
const reportBlock = (report, already, earlier = false) =>
  h('div', { class: 'report' },
    h('p', {}, h('strong', {}, `${LABS[report.lab]} · ${formatDate(report.collectedOn)}`),
      earlier && h('span', { class: 'muted' }, ` · ${t('earlierValues')}`),
      report.reportNumber && ` · ${report.reportNumber}`,
      report.source === 'read from a scan' && h('span', { class: 'muted' }, ` · ${t('fromScan')}`)),
    already && h('p', { class: 'muted' }, t('alreadySaved')),
    !already && report.warnings.length > 0 && h('div', {},
      h('p', { class: 'error' }, t('importWarnings')),
      h('ul', { class: 'warnings' }, report.warnings.map((w) => h('li', {}, w)))),
    !already && h('details', { open: true },
      h('summary', {}, t('check')),
      h('table', {},
        h('thead', {}, h('tr', {}, ['testName', 'value', 'printed', 'limits'].map((key) => h('th', {}, t(key))))),
        h('tbody', {}, report.results.map(resultRow))),
      (report.notes ?? []).map((note) => h('p', { class: 'muted' }, note))),
  );

/** `known` is shared with the PDF list, so a person created by either is found by both. */
export function importPanel(file, { known, selectPerson, refreshPeople }) {
  const panel = h('section', { class: 'panel' });
  const title = h('h2', {}, file.name);
  let data;
  let preview;
  let choice;
  let checked = false;
  let busy = false;
  let done = null;
  let error = null;

  function draw() {
    if (!preview) {
      panel.replaceChildren(title,
        error
          ? h('div', {}, h('p', { class: 'error', role: 'alert' }, t(error.message)),
              h('ul', { class: 'warnings' }, (error.body?.problems ?? []).map((p) => h('li', {}, p))))
          : h('p', { class: 'muted' }, t('reading')));
      return;
    }
    const already = (report) => report.savedFor.includes(choice);
    const fresh = [...preview.reports, ...preview.earlier].filter((r) => !already(r));
    const select = h('select', {
      disabled: busy || done !== null,
      onchange: () => { choice = select.value === NEW ? NEW : Number(select.value); checked = false; draw(); },
    },
      known.map((p) => h('option', { value: p.id }, p.name)),
      h('option', { value: NEW }, t('newPerson', { name: preview.person.name })),
    );
    select.value = choice;
    replaceWith(panel, title,
      h('label', {}, t('person'), select),
      done === null && h('p', { class: 'error' }, t('importUnchecked')),
      ...preview.reports.map((r) => reportBlock(r, already(r))),
      ...preview.earlier.map((e) => reportBlock(e, already(e), true)),
      ...[
        error && h('p', { class: 'error', role: 'alert' }, t(error.message)),
        done && h('p', { class: 'ok', role: 'status' }, t('importSaved', done)),
        done?.earlier > 0 && h('p', { class: 'ok' }, t('earlierSaved', { count: done.earlier })),
        done === null && fresh.length > 0 && h('label', { class: 'inline' },
          h('input', { type: 'checkbox', checked, onchange: (e) => { checked = e.target.checked; draw(); } }),
          t('importChecked')),
        done === null && fresh.length > 0 && h('button', { class: 'primary', disabled: busy || !checked, onclick: save },
          fresh.some((r) => r.warnings.length) ? t('saveAnyway')
            : fresh.length === 1 ? t('saveReport') : t('saveReports', { count: fresh.length })),
      ].filter(Boolean),
    );
  }

  async function save() {
    busy = true;
    error = null;
    draw();
    try {
      if (choice === NEW) {
        const person = await api('POST', '/people', { json: preview.person });
        known.push(person);
        choice = person.id;
        await refreshPeople();
      }
      // The box above was ticked with the warnings in view, so they are accepted.
      done = await api('POST', `/people/${choice}/import?acceptWarnings=1`, { json: { data, fileName: file.name } });
      selectPerson(choice);
    } catch (failed) {
      error = failed;
    }
    busy = false;
    draw();
  }

  async function read() {
    try {
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('bad_json');
      }
      preview = await api('POST', '/import/preview', { json: { data } });
      // The server matches by number or name; a different birth date still means someone else.
      const match = known.find((p) => p.id === preview.suggestedPersonId) ?? known.find((p) => samePatient(p, preview.person));
      choice = match && !(match.birthDate && preview.person.birthDate && match.birthDate !== preview.person.birthDate) ? match.id : NEW;
    } catch (failed) {
      error = failed;
    }
    draw();
  }

  draw();
  read();
  return panel;
}
