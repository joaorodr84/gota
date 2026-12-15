import { api } from '../../api.js';
import { h } from '../../dom.js';
import { formatDate, formatNumber, t } from '../../i18n.js';
import { dose, itemsOf, perDay, SLOTS, title } from '../../meds.js';

// A prescription item waiting to become a medicine: set by the prescriptions tab.
let pending = null;
export const addFromItem = (prescriptionId, item) => {
  pending = { prescriptionId, item };
  location.hash = '#/medication/medicines';
};

export const scheduleText = (s) => {
  if (s.kind === 'daily') {
    return SLOTS.filter((slot) => s[slot] > 0).map((slot) => `${dose(s[slot])} ${t(slot)}`).join(', ') || '—';
  }
  return s.amount > 0 ? `${dose(s.amount)} ${t(`kind_${s.kind}`)}` : t(`kind_${s.kind}`);
};

const numberInput = (value, step = 'any') =>
  h('input', { type: 'number', min: 0, step, inputmode: 'decimal', value: value ?? '' });
const read = (input) => (input.value === '' ? null : Number(input.value));

function medicineForm({ person, data }, medicine, item, done) {
  const from = item?.item;
  const message = h('p', { class: 'error', role: 'alert' });
  const field = {
    name: h('input', { value: medicine?.name ?? from?.substance ?? from?.description ?? '', required: true }),
    brand: h('input', { value: medicine?.brand ?? from?.brand ?? '' }),
    strength: h('input', { value: medicine?.strength ?? from?.strength ?? '' }),
    form: h('input', { value: medicine?.form ?? from?.form ?? '' }),
    purpose: h('input', { value: medicine?.purpose ?? '' }),
    notes: h('input', { value: medicine?.notes ?? '' }),
    unitsPerPackage: numberInput(medicine?.unitsPerPackage ?? from?.units),
    unitsAtHome: numberInput(medicine?.atHome?.units),
    startedOn: h('input', { type: 'date', value: medicine?.startedOn ?? '' }),
  };
  const schedule = medicine?.schedule ?? { kind: 'daily' };
  const kind = h('select', {}, ['daily', 'weekly', 'monthly', 'needed'].map((k) => h('option', { value: k }, t(`kind_${k}`))));
  kind.value = schedule.kind;
  const slots = Object.fromEntries(SLOTS.map((slot) => [slot, numberInput(schedule[slot] || '')]));
  const perDose = numberInput(schedule.amount || '');
  const daily = h('div', { class: 'row doses' }, SLOTS.map((slot) => h('label', {}, t(slot), slots[slot])));
  const other = h('label', {}, t('unitsEachTime'), perDose);
  const showKind = () => {
    daily.hidden = kind.value !== 'daily';
    other.hidden = kind.value === 'daily';
  };
  kind.addEventListener('change', showKind);
  showKind();
  const inUse = h('input', { type: 'checkbox', checked: medicine?.inUse ?? true });
  const recounted = h('input', { type: 'checkbox' });

  // Items of this person's prescriptions that are not yet any medicine.
  const loose = data.prescriptions.flatMap((p) =>
    p.items.filter((i) => i.medicineId === null).map((i) => ({ prescriptionId: p.id, item: i, date: p.issuedOn })));
  const ticks = loose.map((entry) => ({
    entry,
    box: h('input', { type: 'checkbox', checked: entry.item.id === from?.id && entry.prescriptionId === item.prescriptionId }),
  }));

  return h('form', {
    class: 'panel medicine-form',
    onsubmit: async (event) => {
      event.preventDefault();
      message.textContent = '';
      const json = {
        ...Object.fromEntries(['name', 'brand', 'strength', 'form', 'purpose', 'notes'].map((k) => [k, field[k].value])),
        unitsPerPackage: read(field.unitsPerPackage),
        unitsAtHome: read(field.unitsAtHome),
        recounted: recounted.checked,
        startedOn: field.startedOn.value || null,
        stoppedOn: medicine?.stoppedOn ?? null,
        inUse: inUse.checked,
        schedule: kind.value === 'daily'
          ? { kind: 'daily', ...Object.fromEntries(SLOTS.map((slot) => [slot, read(slots[slot]) ?? 0])) }
          : { kind: kind.value, amount: read(perDose) ?? 0 },
        links: ticks.filter((tick) => tick.box.checked).map((tick) => ({ prescriptionId: tick.entry.prescriptionId, itemId: tick.entry.item.id })),
      };
      try {
        await (medicine
          ? api('PATCH', `/medicines/${medicine.id}`, { json })
          : api('POST', `/people/${person.id}/medicines`, { json }));
        done();
      } catch (error) {
        message.textContent = t(error.message);
      }
    },
  },
    h('h2', {}, medicine ? title(medicine) : t('addMedicine')),
    from?.instructions && h('p', {}, `${t('guideSays')}: «${from.instructions}» ${t('confirmDose')}`),
    h('div', { class: 'fields' },
      h('label', {}, t('name'), field.name),
      h('label', {}, t('brand'), field.brand),
      h('label', {}, t('strength'), field.strength),
      h('label', {}, t('form'), field.form),
      h('label', {}, t('purpose'), field.purpose),
      h('label', {}, t('notes'), field.notes),
      h('label', {}, t('unitsPerPackage'), field.unitsPerPackage),
      h('label', {}, t('startedOn'), field.startedOn),
    ),
    h('label', { class: 'narrow' }, t('howOften'), kind),
    daily,
    other,
    h('label', {}, t('unitsAtHome'), field.unitsAtHome),
    medicine?.atHome && h('p', { class: 'muted' }, t('countedOn', { date: formatDate(medicine.atHome.on) })),
    medicine?.atHome && h('label', { class: 'inline' }, recounted, t('recounted')),
    h('label', { class: 'inline' }, inUse, t('inUse')),
    ticks.length > 0 && h('fieldset', {},
      h('legend', {}, t('linkItems')),
      ticks.map(({ entry, box }) => h('label', { class: 'inline' }, box, `${entry.item.description} (${formatDate(entry.date)})`)),
    ),
    h('div', { class: 'row actions' },
      h('button', { class: 'primary' }, t('save')),
      h('button', { type: 'button', onclick: done }, t('cancel')),
    ),
    message,
  );
}

export function medicinesTab(ctx) {
  const { data, redraw } = ctx;
  const editor = h('div', {});
  const close = () => {
    editor.replaceChildren();
    redraw();
  };
  const edit = (medicine, item = null) => {
    editor.replaceChildren(medicineForm(ctx, medicine, item, close));
    editor.scrollIntoView?.({ block: 'nearest' });
  };

  const rows = [...data.medicines]
    .sort((a, b) => Number(b.inUse) - Number(a.inUse) || title(a).localeCompare(title(b)))
    .map((medicine) =>
      h('tr', { class: medicine.inUse ? null : 'stopped' },
        h('td', {}, title(medicine),
          h('div', { class: 'muted' }, [medicine.brand, medicine.purpose, !medicine.inUse && t('stopped')].filter(Boolean).join(' · '))),
        h('td', { 'data-label': t('howOften') }, scheduleText(medicine.schedule),
          perDay(medicine.schedule) > 0 && h('div', { class: 'muted' }, t('unitsADay', { units: formatNumber(perDay(medicine.schedule)) }))),
        h('td', { 'data-label': t('unitsAtHome') }, medicine.atHome ? formatNumber(medicine.atHome.units) : '—',
          medicine.atHome && h('div', { class: 'muted' }, formatDate(medicine.atHome.on))),
        h('td', {}, h('div', { class: 'row' },
          h('button', { onclick: () => edit(medicine) }, t('edit')),
          h('button', {
            class: 'danger',
            onclick: async () => {
              const count = itemsOf(data.prescriptions, medicine.id).length;
              if (!confirm(t('confirmDeleteMedicine', { name: title(medicine), count }))) return;
              await api('DELETE', `/medicines/${medicine.id}`);
              redraw();
            },
          }, t('delete')),
        )),
      ));

  if (pending) {
    const item = pending;
    pending = null;
    edit(null, item);
  }
  return [
    h('p', {}, h('button', { class: 'primary', onclick: () => edit(null) }, t('addMedicine'))),
    editor,
    rows.length === 0 ? h('p', {}, t('noMedicines')) : h('div', { class: 'sheet' }, h('table', { class: 'cards' },
      h('thead', {}, h('tr', {}, h('th', {}, t('medicine')), h('th', {}, t('howOften')), h('th', {}, t('unitsAtHome')), h('th', {}))),
      h('tbody', {}, rows),
    )),
  ];
}
