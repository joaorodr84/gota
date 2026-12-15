import { api } from '../../api.js';
import { h, replaceWith } from '../../dom.js';
import { formatDate, t } from '../../i18n.js';
import { isExpired, localToday, packagesLeft, title } from '../../meds.js';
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
      replaceWith(preview,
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

function prescriptionForm({ person, data }, prescription, done) {
  const message = h('p', { class: 'error', role: 'alert' });
  const field = (key, type = 'text') => h('input', { type, value: prescription?.[key] ?? '' });
  const fields = {
    number: field('number'), issuedOn: field('issuedOn', 'date'), doctor: field('doctor'),
    reason: field('reason'), accessCode: field('accessCode'), optionCode: field('optionCode'),
  };
  if (!prescription) fields.issuedOn.value = localToday();
  // A year after the date, the validity of a long-term prescription; the user changes it for others.
  const aYearOn = () => `${Number(fields.issuedOn.value.slice(0, 4)) + 1}${fields.issuedOn.value.slice(4)}`.replace(/-02-29$/, '-02-28');

  const rows = [];
  const list = h('div', {});
  function addRow(item) {
    const medicine = h('select', {}, h('option', { value: '' }, t('noMedicine')),
      data.medicines.map((m) => h('option', { value: m.id }, title(m))));
    medicine.value = item?.medicineId ?? '';
    const description = h('input', { value: item?.description ?? '', required: true });
    const packages = h('input', { type: 'number', min: 0, max: 999, step: 1, value: item?.packages ?? '', required: true });
    const before = h('input', { type: 'number', min: 0, max: 999, step: 1, value: item?.collectedBefore ?? 0 });
    const validUntil = h('input', { type: 'date', value: item?.validUntil ?? (fields.issuedOn.value && aYearOn()), required: true });
    medicine.addEventListener('change', () => {
      const chosen = data.medicines.find((m) => m.id === Number(medicine.value));
      if (chosen && !description.value) description.value = title(chosen);
    });
    const row = {
      read: () => ({
        id: item?.id,
        medicineId: medicine.value ? Number(medicine.value) : null,
        description: description.value,
        packages: Number(packages.value),
        collectedBefore: Number(before.value || 0),
        validUntil: validUntil.value,
      }),
    };
    const box = h('fieldset', {},
      h('div', { class: 'fields' },
        h('label', {}, t('medicine'), medicine),
        h('label', {}, t('asPrescribed'), description),
        h('label', {}, t('packages'), packages),
        h('label', {}, t('collectedBefore'), before),
        h('label', {}, t('validUntil'), validUntil),
      ),
      h('button', {
        type: 'button', class: 'danger',
        onclick: () => { rows.splice(rows.indexOf(row), 1); box.remove(); },
      }, t('removeLine')),
    );
    rows.push(row);
    list.append(box);
  }
  (prescription?.items ?? [null]).forEach(addRow);

  return h('form', {
    class: 'panel medicine-form',
    onsubmit: async (event) => {
      event.preventDefault();
      message.textContent = '';
      const json = { ...Object.fromEntries(Object.entries(fields).map(([k, input]) => [k, input.value])), items: rows.map((r) => r.read()) };
      try {
        await (prescription
          ? api('PATCH', `/prescriptions/${prescription.id}`, { json })
          : api('POST', `/people/${person.id}/prescriptions`, { json }));
        done();
      } catch (error) {
        message.textContent = t(error.message);
      }
    },
  },
    h('h2', {}, prescription ? t('editPrescription') : t('typePrescription')),
    h('div', { class: 'fields' },
      h('label', {}, t('issuedOn'), fields.issuedOn),
      h('label', {}, t('prescriber'), fields.doctor),
      h('label', {}, t('reason'), fields.reason),
      h('label', {}, t('prescriptionNumber'), fields.number),
      h('label', {}, t('accessCode'), fields.accessCode),
      h('label', {}, t('optionCode'), fields.optionCode),
    ),
    list,
    h('p', {}, h('button', { type: 'button', onclick: () => addRow(null) }, t('addLine'))),
    h('div', { class: 'row actions' },
      h('button', { class: 'primary' }, t('save')),
      h('button', { type: 'button', onclick: done }, t('cancel')),
    ),
    message,
  );
}

function card(prescription, { redraw, data }, edit) {
  const medicineOf = (item) => data.medicines.find((m) => m.id === item.medicineId);
  return h('section', { class: 'panel' },
    h('h2', {}, `${formatDate(prescription.issuedOn)} · ${prescription.doctor || t('noDoctor')}`),
    h('p', { class: 'muted' }, `${t('prescriptionNumber')}: ${prescription.number || '—'}`),
    h('div', { class: 'sheet' }, h('table', { class: 'cards' },
      h('thead', {}, h('tr', {}, h('th', {}, t('medicine')), h('th', {}, t('packagesLeft')), h('th', {}, t('validUntil')))),
      h('tbody', {}, prescription.items.map((item) =>
        h('tr', {},
          h('td', {}, item.description, item.instructions && h('div', { class: 'muted' }, item.instructions),
            medicineOf(item)
              ? h('div', { class: 'muted' }, t('linkedTo', { name: title(medicineOf(item)) }))
              : h('button', { onclick: () => addFromItem(prescription.id, item) }, t('addAsMedicine'))),
          h('td', { 'data-label': t('packagesLeft') }, `${packagesLeft(data.visits, prescription.id, item)} / ${item.packages}`),
          h('td', { 'data-label': t('validUntil') }, formatDate(item.validUntil),
            isExpired(item, localToday()) && h('span', { class: 'flag' },
              packagesLeft(data.visits, prescription.id, item) > 0 ? t('expiredLost') : t('expired'))),
        ),
      )),
    )),
    h('div', { class: 'row actions' },
      h('button', { onclick: () => edit(prescription) }, t('edit')),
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
  const editor = h('div', {});
  const close = () => {
    editor.replaceChildren();
    ctx.redraw();
  };
  const edit = (prescription) => {
    editor.replaceChildren(prescriptionForm(ctx, prescription, close));
    editor.scrollIntoView?.({ block: 'nearest' });
  };
  const list = [...ctx.data.prescriptions].sort((a, b) => b.issuedOn.localeCompare(a.issuedOn));
  return [
    guideUpload(ctx),
    h('p', {}, h('button', { onclick: () => edit(null) }, t('typePrescription'))),
    editor,
    list.length === 0 ? h('p', {}, t('noPrescriptions')) : list.map((p) => card(p, ctx, edit)),
  ];
}
