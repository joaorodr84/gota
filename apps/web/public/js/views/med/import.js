import { api } from '../../api.js';
import { h, replaceWith } from '../../dom.js';
import { formatDate, t } from '../../i18n.js';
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
    const meds = medicines.map((m) => tick(m,
      `${m.key} · ${scheduleText(m.schedule)}${m.inUse ? '' : ` · ${t('stopped')}`}`));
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
          event.target.disabled = true;
          try {
            const counts = await api('POST', `/people/${person.id}/workbook`, { json: {
              medicines: meds.filter((m) => m.box.checked).map((m) => m.entry),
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
