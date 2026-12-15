import { api } from '../../api.js';
import { h } from '../../dom.js';
import { formatDate, t } from '../../i18n.js';
import { localToday, openLines, packagesLeft, title } from '../../meds.js';

const nameOf = (data, item) => {
  const medicine = data.medicines.find((m) => m.id === item.medicineId);
  return medicine ? title(medicine) : item.description;
};

/** A count with a button each side, so a visit is a few taps and no typing. */
function stepper(start, max, label) {
  const input = h('input', { type: 'number', min: 0, max, step: 1, value: start, 'aria-label': label, inputmode: 'numeric' });
  const move = (by) => (input.value = Math.min(max, Math.max(0, Number(input.value) + by)));
  return {
    input,
    element: h('div', { class: 'stepper' },
      h('button', { type: 'button', 'aria-label': `${t('less')}: ${label}`, onclick: () => move(-1) }, '−'),
      input,
      h('button', { type: 'button', 'aria-label': `${t('more')}: ${label}`, onclick: () => move(1) }, '+'),
    ),
  };
}

function visitForm({ person, data }, visit, done) {
  const message = h('p', { class: 'error', role: 'alert' });
  const today = localToday();
  const day = h('input', { type: 'date', value: visit?.date ?? today, max: today, required: true });
  const chosen = (prescriptionId, itemId) =>
    (visit?.items ?? []).filter((l) => l.prescriptionId === prescriptionId && l.itemId === itemId)
      .reduce((sum, l) => sum + l.packages, 0);
  // When correcting a visit, its own packages count as still to collect.
  const lines = visit
    ? data.prescriptions.flatMap((prescription) => prescription.items.map((item) => ({
        prescription, item, left: packagesLeft(data.visits, prescription.id, item) + chosen(prescription.id, item.id),
      }))).filter((line) => line.left > 0)
    : openLines(data, today);
  const rows = lines.map((line) => {
    const label = nameOf(data, line.item);
    const count = stepper(chosen(line.prescription.id, line.item.id), line.left, label);
    return { line, count, element: h('li', {},
      h('div', {}, label, h('div', { class: 'muted' },
        `${t('prescriptionOf', { date: formatDate(line.prescription.issuedOn) })} · ${t('leftCount', { count: line.left })}`)),
      count.element,
    ) };
  });
  if (rows.length === 0) return h('p', {}, t('nothingToCollect'));

  return h('form', {
    class: 'panel',
    onsubmit: async (event) => {
      event.preventDefault();
      message.textContent = '';
      const items = rows.filter((r) => Number(r.count.input.value) > 0).map((r) => ({
        prescriptionId: r.line.prescription.id, itemId: r.line.item.id, packages: Number(r.count.input.value),
      }));
      const json = { date: day.value, items };
      try {
        await (visit ? api('PATCH', `/visits/${visit.id}`, { json }) : api('POST', `/people/${person.id}/visits`, { json }));
        done();
      } catch (error) {
        message.textContent = t(error.message);
      }
    },
  },
    h('h2', {}, visit ? t('editVisit') : t('recordVisit')),
    h('label', { class: 'narrow' }, t('date'), day),
    h('ul', { class: 'lines' }, rows.map((r) => r.element)),
    h('div', { class: 'row actions' },
      h('button', { class: 'primary' }, t('saveVisit')),
      visit && h('button', { type: 'button', onclick: done }, t('cancel')),
    ),
    message,
  );
}

export function visitsTab(ctx) {
  const { data, redraw } = ctx;
  const editor = h('div', {}, visitForm(ctx, null, redraw));
  const edit = (visit) => {
    editor.replaceChildren(visitForm(ctx, visit, redraw));
    editor.scrollIntoView?.({ block: 'nearest' });
  };
  const itemOf = (line) => data.prescriptions.find((p) => p.id === line.prescriptionId)?.items.find((i) => i.id === line.itemId);
  const past = [...data.visits].sort((a, b) => b.date.localeCompare(a.date));

  return [
    editor,
    past.length > 0 && h('h2', {}, t('pastVisits')),
    past.length > 0 && h('div', { class: 'sheet' }, h('table', { class: 'cards' },
      h('tbody', {}, past.map((visit) => h('tr', {},
        h('td', {}, formatDate(visit.date)),
        h('td', {}, visit.items.map((line) => {
          const item = itemOf(line);
          return h('div', {}, `${line.packages} × ${item ? nameOf(data, item) : '?'}`);
        })),
        h('td', {}, h('div', { class: 'row' },
          h('button', { onclick: () => edit(visit) }, t('edit')),
          h('button', {
            class: 'danger',
            onclick: async () => {
              if (!confirm(t('confirmDeleteVisit', { date: formatDate(visit.date) }))) return;
              await api('DELETE', `/visits/${visit.id}`);
              redraw();
            },
          }, t('delete')),
        )),
      ))),
    )),
  ];
}
