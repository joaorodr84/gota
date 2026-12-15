import { api } from '../../api.js';
import { h } from '../../dom.js';
import { formatDate, t } from '../../i18n.js';
import { title } from '../../meds.js';
import { addFromItem } from './medicines.js';

/** Reads a guide, shows what was read, and saves it only when the user says so. */
function guideUpload({ person, redraw }) {
  const message = h('p', { class: 'error', role: 'alert' });
  const preview = h('div', {});
  const input = h('input', { type: 'file', accept: 'application/pdf,.pdf' });

  const fail = (error) => (message.textContent = t(error.message));

  async function save(file, accept) {
    try {
      await api('POST', `/people/${person.id}/guides${accept ? '?acceptWarnings=1' : ''}`, { file });
      redraw();
    } catch (error) {
      fail(error);
    }
  }

  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    message.textContent = '';
    preview.replaceChildren();
    try {
      const guide = await api('POST', '/guides/parse', { file });
      preview.replaceChildren(
        h('p', {}, t('guideFor', { name: guide.patientName ?? '?', date: guide.issuedOn ? formatDate(guide.issuedOn) : '?' })),
        h('ul', {}, guide.items.map((item) => h('li', {}, `${item.quantity ?? '?'} × ${item.description}`))),
        guide.warnings.length > 0 && h('ul', { class: 'warnings' }, guide.warnings.map((w) => h('li', {}, w))),
        h('button', { class: 'primary', onclick: () => save(file, guide.warnings.length > 0) },
          guide.warnings.length > 0 ? t('saveAnyway') : t('saveGuide')),
      );
    } catch (error) {
      fail(error);
    }
  });

  return h('section', { class: 'panel' },
    h('h2', {}, t('addGuide')),
    h('p', { class: 'muted' }, t('guideHelp')),
    input, message, preview,
  );
}

function card(prescription, { redraw, data }) {
  const medicineOf = (item) => data.medicines.find((m) => m.id === item.medicineId);
  return h('section', { class: 'panel' },
    h('h2', {}, `${formatDate(prescription.issuedOn)} · ${prescription.doctor || t('noDoctor')}`),
    h('p', { class: 'muted' }, `${t('prescriptionNumber')}: ${prescription.number || '—'}`),
    h('div', { class: 'sheet' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, t('medicine')), h('th', {}, t('packages')), h('th', {}, t('validUntil')))),
      h('tbody', {}, prescription.items.map((item) =>
        h('tr', {},
          h('td', {}, item.description, item.instructions && h('div', { class: 'muted' }, item.instructions),
            medicineOf(item)
              ? h('div', { class: 'muted' }, t('linkedTo', { name: title(medicineOf(item)) }))
              : h('button', { onclick: () => addFromItem(prescription.id, item) }, t('addAsMedicine'))),
          h('td', {}, String(item.packages)),
          h('td', {}, formatDate(item.validUntil)),
        ),
      )),
    )),
    h('div', { class: 'row actions' },
      prescription.hasFile && h('a', { class: 'button', href: `/api/prescriptions/${prescription.id}/file` }, t('download')),
      h('button', {
        class: 'danger',
        onclick: async () => {
          if (!confirm(t('confirmDeletePrescription', { date: formatDate(prescription.issuedOn) }))) return;
          await api('DELETE', `/prescriptions/${prescription.id}`);
          redraw();
        },
      }, t('delete')),
    ),
  );
}

export function prescriptionsTab(ctx) {
  const list = [...ctx.data.prescriptions].sort((a, b) => b.issuedOn.localeCompare(a.issuedOn));
  return [
    guideUpload(ctx),
    list.length === 0 ? h('p', {}, t('noPrescriptions')) : list.map((p) => card(p, ctx)),
  ];
}
