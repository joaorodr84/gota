// A scanned report: its pages on one side, what OCR made of them on the other. Every value has to
// be ticked against the page before any of it is saved.
import { api } from '../api.js';
import { NEW, samePatient } from '../batch.js';
import { h } from '../dom.js';
import { language, t } from '../i18n.js';
import { LABS } from '../model.js';
import { scanData } from '../scan-data.js';
import { CATALOG } from '../../shared/catalog.js';
import { flagFor } from '../../shared/engine.js';
import { toNumber } from '../../shared/text.js';

const { emptyRow, reportFile, rowProblem, rowsFromParsed } = scanData({ CATALOG, flagFor, toNumber });

const testOptions = () =>
  ['blood', 'urine'].map((specimen) =>
    h('optgroup', { label: t(specimen) },
      Object.entries(CATALOG)
        .filter(([, test]) => test.specimen === specimen)
        .map(([id, test]) => h('option', { value: id }, test.unit ? `${test[language]} (${test.unit})` : test[language]))));

/** `known` is shared with the other lists on the Add page. */
export function scanPanel(file, { known, selectPerson, refreshPeople }) {
  const panel = h('section', { class: 'panel' });
  const title = h('h2', {}, file.name);
  let images = null;
  let error = null;
  let busy = false;
  let done = null;
  let patient = { name: '', birthDate: null, beneficiaryNumber: null };
  let choice = known[0]?.id ?? NEW;
  const form = { lab: '', collectedOn: '', reportNumber: '', requestedBy: '' };
  let rows = [emptyRow()];
  let status;

  const problems = () => rows.map((row) => rowProblem(row, rows)).filter(Boolean);
  const ready = () =>
    form.lab && form.collectedOn && rows.length > 0 && problems().length === 0 && (choice !== NEW || patient.name.trim());

  // Typing must not redraw the form, or the field being typed in would lose the cursor.
  function refresh() {
    const left = rows.filter((row) => rowProblem(row, rows) !== null).length;
    status.textContent = left ? t('scanLeft', { count: left }) : '';
    panel.querySelector('.scan-save').disabled = busy || !ready();
    for (const [i, hint] of panel.querySelectorAll('.scan-problem').entries()) {
      const problem = rowProblem(rows[i], rows);
      hint.textContent = problem && problem !== 'scanUnchecked' ? t(problem) : '';
    }
  }

  const field = (label, value, set, attributes = {}) =>
    h('label', {}, label,
      h('input', { value, ...attributes, oninput: (e) => { set(e.target.value); refresh(); } }));

  function rowFields(row) {
    const test = h('select', { 'aria-label': t('testName') }, h('option', { value: '' }, t('chooseTest')), testOptions());
    test.value = row.test;
    const box = h('input', { type: 'checkbox', checked: row.checked, onchange: (e) => { row.checked = e.target.checked; refresh(); } });
    // A changed row has to be looked at again.
    const change = (key) => (value) => { row[key] = value; row.checked = false; box.checked = false; };
    test.addEventListener('change', () => { change('test')(test.value); refresh(); });
    return h('fieldset', { class: 'scan-row' },
      test,
      h('div', { class: 'scan-values' },
        field(t('value'), row.value, change('value'), { inputmode: 'text', autocomplete: 'off' }),
        field(t('scanLow'), row.low, change('low'), { inputmode: 'decimal' }),
        field(t('scanHigh'), row.high, change('high'), { inputmode: 'decimal' })),
      h('p', { class: 'scan-problem error' }),
      h('label', { class: 'inline' }, box, t('scanChecked')),
      h('button', { onclick: () => { rows = rows.filter((other) => other !== row); draw(); } }, t('remove')),
    );
  }

  function draw() {
    if (!images) {
      panel.replaceChildren(title,
        error ? h('p', { class: 'error', role: 'alert' }, t(error.message))
          : h('p', { class: 'muted', role: 'status' }, t('scanReading')));
      return;
    }
    const lab = h('select', { onchange: () => { form.lab = lab.value; refresh(); } },
      h('option', { value: '' }, t('scanChooseLab')),
      Object.entries(LABS).map(([id, name]) => h('option', { value: id }, name)));
    lab.value = form.lab;
    const person = h('select', { onchange: () => { choice = person.value === NEW ? NEW : Number(person.value); draw(); } },
      known.map((p) => h('option', { value: p.id }, p.name)),
      h('option', { value: NEW }, t('newPerson', { name: patient.name || '…' })));
    person.value = choice;
    status = h('p', { class: 'muted', role: 'status' });
    panel.replaceChildren(title,
      h('p', { class: 'error' }, t('scanWarning')),
      h('div', { class: 'scan' },
        h('div', { class: 'scan-pages' },
          images.map((src, i) => h('img', { src, alt: t('scanPage', { page: i + 1 }) }))),
        h('div', {},
          h('label', {}, t('person'), person),
          choice === NEW && field(t('name'), patient.name, (v) => (patient.name = v)),
          h('label', {}, t('scanLab'), lab),
          field(t('scanDate'), form.collectedOn, (v) => (form.collectedOn = v), { type: 'date' }),
          field(t('scanNumber'), form.reportNumber, (v) => (form.reportNumber = v)),
          field(t('scanDoctor'), form.requestedBy, (v) => (form.requestedBy = v)),
          rows.map(rowFields),
          h('button', { onclick: () => { rows.push(emptyRow()); draw(); } }, t('scanAdd')),
          status,
          error && h('p', { class: 'error', role: 'alert' }, t(error.message)),
          done
            ? h('p', { class: 'ok', role: 'status' }, done.saved ? t('saved') : t('alreadySaved'))
            : h('button', { class: 'primary scan-save', onclick: save }, t('saveReport')),
        ),
      ),
    );
    if (!done) refresh();
  }

  async function save() {
    busy = true;
    error = null;
    refresh();
    try {
      if (choice === NEW) {
        const created = await api('POST', '/people', { json: { ...patient, name: patient.name.trim() } });
        known.push(created);
        choice = created.id;
        await refreshPeople();
      }
      const person = known.find((p) => p.id === choice);
      const data = reportFile({ ...form, person, rows });
      // Every row was ticked against the page, which is what a warning would ask for.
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
      const answer = await api('POST', '/scan', { file });
      images = answer.images;
      const { parsed } = answer;
      if (parsed) {
        patient = parsed.patient;
        patient.name ??= '';
        Object.assign(form, {
          lab: parsed.lab,
          collectedOn: parsed.collectedOn ?? '',
          reportNumber: parsed.reportNumber ?? '',
          requestedBy: parsed.requestedBy ?? '',
        });
        if (parsed.results.length) rows = rowsFromParsed(parsed.results);
        choice = known.find((p) => samePatient(p, patient))?.id ?? (patient.name ? NEW : choice);
      }
    } catch (failed) {
      error = failed;
    }
    draw();
  }

  draw();
  read();
  return panel;
}
