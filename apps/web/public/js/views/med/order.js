import { h } from '../../dom.js';
import { t } from '../../i18n.js';
import { forecast, localToday, needsRenewal, openLines, pharmacyRequest, pharmacyText, renewalTexts, title } from '../../meds.js';
import { copyBox } from './copy.js';
import { workedOut } from './todo.js';

/** The request for a new prescription, ticked for what is running out. */
function renewal({ data, person, warnDays }, today) {
  const due = needsRenewal(data, today, warnDays);
  const ticks = data.medicines
    .filter((m) => m.inUse)
    .sort((a, b) => title(a).localeCompare(title(b)))
    .map((medicine) => ({ medicine, box: h('input', { type: 'checkbox', checked: due.includes(medicine.id), onchange: () => write() }) }));
  const texts = h('div', {});
  function write() {
    const chosen = ticks.filter((x) => x.box.checked).map((x) => x.medicine.id);
    texts.replaceChildren(...renewalTexts(data, chosen, person.name).map(({ doctor, text }) => {
      const box = copyBox(`${t('renewalMessage')} ${doctor}`);
      box.set(text);
      return h('div', {}, h('h3', {}, doctor || t('noDoctor')), box.element);
    }));
  }
  if (ticks.length === 0) return null;
  write();
  return h('section', { class: 'panel' },
    h('h2', {}, t('renewalMessage')),
    h('p', { class: 'muted' }, t('renewalHelp')),
    ticks.map((x) => h('label', { class: 'inline' }, x.box, title(x.medicine))),
    texts,
  );
}

export function orderTab(ctx) {
  const { data, person, maxMonths } = ctx;
  const today = localToday();
  const open = openLines(data, today);
  const rows = data.medicines
    .filter((m) => m.inUse)
    .map((medicine) => ({ medicine, left: open.filter((l) => l.item.medicineId === medicine.id).reduce((n, l) => n + l.left, 0) }))
    .filter((row) => row.left > 0)
    .sort((a, b) => title(a.medicine).localeCompare(title(b.medicine)));
  if (rows.length === 0) return [h('p', {}, t('nothingToCollect')), renewal(ctx, today)];

  const box = copyBox(t('pharmacyMessage'));
  const warnings = h('ul', { class: 'warnings', role: 'status' });
  const output = h('section', { class: 'panel', hidden: true }, h('h2', {}, t('pharmacyMessage')), warnings, box.element);

  function write() {
    const wanted = new Map(rows.map((r) => [r.medicine.id, Math.max(0, Math.floor(Number(r.input.value) || 0))]));
    const request = pharmacyRequest(data, wanted, today, maxMonths);
    output.hidden = request.groups.length === 0;
    warnings.replaceChildren(...request.warnings.map((w) =>
      h('li', {}, t(`warn_${w.type}`, { name: title(w.medicine), count: w.count, months: w.months }))));
    box.set(pharmacyText(request.groups, person.name));
  }

  for (const row of rows) {
    row.input = h('input', { type: 'number', min: 0, max: row.left, step: 1, value: 0, inputmode: 'numeric', 'aria-label': title(row.medicine), oninput: write });
    const move = (by) => {
      row.input.value = Math.min(row.left, Math.max(0, Number(row.input.value) + by));
      write();
    };
    row.element = h('li', {},
      h('div', {}, title(row.medicine), h('div', { class: 'muted' }, workedOut({ medicine: row.medicine, forecast: forecast(data, row.medicine, today) }))),
      h('div', { class: 'stepper' },
        h('button', { type: 'button', 'aria-label': `${t('less')}: ${title(row.medicine)}`, onclick: () => move(-1) }, '−'),
        row.input,
        h('button', { type: 'button', 'aria-label': `${t('more')}: ${title(row.medicine)}`, onclick: () => move(1) }, '+'),
      ),
    );
  }
  return [h('p', {}, t('chooseToBuy')), h('ul', { class: 'lines' }, rows.map((r) => r.element)), output, renewal(ctx, today)];
}
