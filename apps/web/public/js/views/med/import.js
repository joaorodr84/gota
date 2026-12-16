import { api } from '../../api.js';
import { h, replaceWith } from '../../dom.js';
import { formatDate, t } from '../../i18n.js';
import { askedSchedule } from '../../meds.js';
import { scheduleText } from './medicines.js';

/** Shows what the workbook holds; only the ticked entries are saved. */
export function importTab({ person, people, data }) {
  const message = h('p', { class: 'error', role: 'alert' });
  const done = h('p', { class: 'ok', role: 'status' });
  const preview = h('div', {});
  const input = h('input', { type: 'file', accept: '.xlsx,.xlsm' });

  function show({ medicines, prescriptions, warnings }) {
    const tick = (entry, label) => {
      const box = h('input', { type: 'checkbox', checked: true });
      return { entry, box, element: h('label', { class: 'inline' }, box, label) };
    };
    // A medicine in use with no time of day would all come in as "as needed", which is wrong for a
    // weekly one and leaves it out of the forecast: each is asked about, "as needed" being the default.
    const meds = medicines.map((m) => {
      const row = tick(m, `${m.key} · ${scheduleText(m.schedule)}${m.inUse ? '' : ` · ${t('stopped')}`}`);
      if (!(m.inUse && m.schedule.kind === 'needed')) return row;
      const kind = h('select', { 'aria-label': `${t('howOften')}: ${m.key}` },
        ['needed', 'weekly', 'monthly'].map((k) => h('option', { value: k }, t(`kind_${k}`))));
      const amount = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', 'aria-label': `${t('unitsEachTime')}: ${m.key}` });
      const sync = () => { amount.hidden = kind.value === 'needed'; };
      kind.addEventListener('change', sync);
      sync();
      row.element = h('div', { class: 'stack' }, row.element,
        m.notes && h('p', { class: 'muted' }, `${t('notes')}: ${m.notes}`),
        h('div', { class: 'row' }, h('label', {}, t('howOften'), kind), h('label', {}, t('unitsEachTime'), amount)));
      row.chosen = () => askedSchedule(kind.value, Number(amount.value));
      return row;
    });
    const scripts = prescriptions.map((p) => tick(p,
      `${formatDate(p.issuedOn)} · ${p.doctor || t('noDoctor')}: ${p.items.map((i) => `${i.packages} × ${i.description}`).join(', ')}`));
    replaceWith(preview,
      warnings.length > 0 && h('ul', { class: 'warnings' }, warnings.map((w) => h('li', {}, t(`import_${w.type}`, { name: w.name })))),
      h('h2', {}, t('tab_medicines')), ...meds.map((m) => m.element),
      h('h2', {}, t('tab_prescriptions')), ...scripts.map((s) => s.element),
      h('p', {}, h('button', {
        class: 'primary',
        onclick: async (event) => {
          message.textContent = '';
          const ticked = meds.filter((m) => m.box.checked);
          // Asked, but not answered: say which one, before anything is sent.
          const unanswered = ticked.find((m) => m.chosen && !m.chosen());
          if (unanswered) {
            message.textContent = `${unanswered.entry.key}: ${t('schedule_empty')}`;
            return;
          }
          event.target.disabled = true;
          try {
            const counts = await api('POST', `/people/${person.id}/workbook`, { json: {
              medicines: ticked.map((m) => (m.chosen ? { ...m.entry, schedule: m.chosen() } : m.entry)),
              prescriptions: scripts.filter((s) => s.box.checked).map((s) => s.entry),
            } });
            preview.replaceChildren();
            done.textContent = t('imported_counts', counts);
          } catch (error) {
            event.target.disabled = false;
            message.textContent = t(error.message);
          }
        },
      }, t('saveTicked'))),
    );
  }

  input.addEventListener('change', async () => {
    if (!input.files[0]) return;
    message.textContent = '';
    done.textContent = '';
    preview.replaceChildren();
    try {
      show(await api('POST', '/workbook/parse', { file: input.files[0] }));
    } catch (error) {
      message.textContent = t(error.message);
    }
  });

  return [
    h('section', { class: 'panel' },
      h('h2', {}, t('importWorkbook')),
      h('p', { class: 'muted' }, t('importHelp')),
      input, message, done,
    ),
    preview,
  ];
}

/** Wipes the person's medication, behind a confirmation that says how much is going. */
function deleteSection({ person, data }) {
  const count = { medicines: data.medicines.length, prescriptions: data.prescriptions.length, visits: data.visits.length };
  if (count.medicines + count.prescriptions + count.visits === 0) return null;
  const message = h('p', { class: 'error', role: 'alert' });
  const done = h('p', { class: 'ok', role: 'status' });
  const button = h('button', {
    class: 'danger',
    onclick: async () => {
      if (!confirm(t('confirmDeleteAllMedication', { ...count, name: person.name }))) return;
      message.textContent = '';
      button.disabled = true;
      try {
        await api('DELETE', `/people/${person.id}/medication`);
        done.textContent = t('medicationDeleted', { name: person.name });
      } catch (error) {
        button.disabled = false;
        message.textContent = t(error.message);
      }
    },
  }, t('deleteAllMedication'));
  return h('section', { class: 'panel' },
    h('h2', {}, t('deleteAllMedication')),
    h('p', { class: 'muted' }, t('deleteAllHelp', { ...count, name: person.name })),
    h('p', {}, button), message, done);
}
