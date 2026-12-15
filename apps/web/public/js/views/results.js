import { api } from '../api.js';
import { chart } from '../chart.js';
import { h } from '../dom.js';
import { formatDate, formatNumber, language, t } from '../i18n.js';
import { gauge, sparkline } from '../marks.js';
import { buildTests, compareReports, countCrossings, groupTests, LABS, timeBetween } from '../model.js';
import { medicationEvents } from '../meds.js';
import { CATALOG } from '../../shared/catalog.js';
import { flagFor } from '../../shared/engine.js';

const shown = (m) => `${m.comparator ?? ''}${typeof m.value === 'number' ? formatNumber(m.value) : m.value}`;
// A word such as "Negativo" takes no unit.
const unit = (m) => (typeof m.value === 'number' ? (m.unit ?? '') : '');

export function limitText({ low, high }) {
  if (low === null && high === null) return '';
  if (low === null) return `< ${formatNumber(high)}`;
  if (high === null) return `> ${formatNumber(low)}`;
  return `${formatNumber(low)} – ${formatNumber(high)}`;
}

const flag = (m) =>
  (m.flag === 'high' || m.flag === 'low') &&
  h('span', { class: 'flag', title: t(m.flag === 'high' ? 'above' : 'below') },
    m.flag === 'high' ? '▲' : '▼',
    h('span', { class: 'flag-word' }, ` ${t(m.flag === 'high' ? 'above' : 'below')}`),
  );

function detail(test, history, choice, change, events, compared) {
  const name = CATALOG[test.id][language];
  const ranges = history.references.filter((r) => r.test === test.id);
  const select = h('select', { onchange: () => change(test.id, select.value) },
    h('option', { value: '' }, t('followPage')),
    h('option', { value: 'report' }, t('ownLimits')),
    ranges.map((r) => h('option', { value: `range:${r.id}` }, `${LABS[r.lab]}: ${limitText(r)} ${r.unit ?? ''} (${formatDate(r.lastSeen)})`)),
  );
  select.value = choice.tests[test.id] ?? '';
  return [
    test.series.length > 0 && chart(test.series, name, events, compared),
    events.length > 0 && h('ol', { class: 'events muted' }, events.map((e) =>
      h('li', {}, `${formatDate(e.date)}: ${t(`event_${e.kind}`, { name: e.name })}`))),
    test.mixedUnits && h('p', { class: 'muted' }, t('otherUnit')),
    ranges.length > 0 && h('label', {}, t('limitsForTest'), select),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, t('date')), h('th', {}, t('lab')), h('th', {}, t('value')), h('th', {}, t('limits')))),
      h('tbody', {}, [...test.measurements].reverse().map((m) =>
        h('tr', { class: [m.flag === 'high' || m.flag === 'low' ? 'is-out' : '', compared.includes(m.date) ? 'is-compared' : ''].join(' ').trim() || null },
          h('td', {}, formatDate(m.date)),
          h('td', {}, LABS[m.lab], m.earlier && h('div', { class: 'muted' }, t('earlierValues'))),
          h('td', { class: 'value' }, `${shown(m)} ${unit(m)}`, flag(m)),
          h('td', {}, limitText(m.limits), m.limits.fallback && ` (${t('fallback')})`),
        ),
      )),
    ),
  ];
}

export async function resultsView({ person, goAdd, reportId, otherId }) {
  if (!person) {
    return [h('h1', {}, t('results')), h('p', {}, t('noResults')), h('button', { class: 'primary', onclick: goAdd }, t('addReports'))];
  }
  const history = await api('GET', `/people/${person.id}/history`);
  if (history.reports.length === 0) {
    return [h('h1', {}, history.person.name), h('p', {}, t('noResults')), h('button', { class: 'primary', onclick: goAdd }, t('addReports'))];
  }

  let choice = history.person.referenceChoice;
  // Off until asked for: medicine names are more telling than the results they sit beside.
  const events = medicationEvents((await api('GET', `/people/${person.id}/medication`)).medicines);
  let showMedication = false;
  let onlyOut = false;
  let onlyCrossed = false;
  // Kept here because every redraw builds the section again.
  let singlesOpen = false;
  // An address kept from another person, or from a deleted report, shows the latest instead.
  const known = (id) => history.reports.some((r) => r.id === id);
  let only = known(reportId) ? reportId : null;
  // The report beside it. There is never one without `only`.
  let other = only !== null && otherId !== only && known(otherId) ? otherId : null;
  const open = new Set();
  const body = h('div', {});

  const save = async () => {
    draw();
    await api('PATCH', `/people/${person.id}`, { json: { referenceChoice: choice } });
  };
  const changeTest = (id, source) => {
    const tests = { ...choice.tests, [id]: source };
    if (!source) delete tests[id];
    choice = { ...choice, tests };
    save();
  };

  // One side of a comparison: each value keeps the limits it was judged against in view.
  const side = (m, i) => {
    const date = pair()[i] ? formatDate(pair()[i].collectedOn) : null;
    if (!m) return h('td', { class: 'side muted', title: t('notInReport'), 'data-label': date }, '—');
    const out = m.flag === 'high' || m.flag === 'low';
    return h('td', { class: out ? 'side value is-out' : 'side value', 'data-label': date },
      `${shown(m)} ${unit(m)}`, flag(m),
      h('div', { class: 'limits muted' }, limitText(m.limits), m.limits.fallback && ` (${t('fallback')})`),
    );
  };

  // Only crossing a limit is coloured: up is not good or bad by itself (compare HDL with LDL).
  const changeCell = (change) => {
    const { delta, percent, crossed, limitsDiffer, reason } = change;
    const amount = () => {
      if (reason) return h('div', { class: 'muted' }, t(`change_${reason}`));
      if (delta === 0) return h('div', { class: 'muted' }, t('change_same'));
      return h('div', {},
        `${delta > 0 ? '▲' : '▼'} ${formatNumber(Math.abs(delta))}`,
        percent !== null && percent !== 0 && h('span', { class: 'muted' }, ` (${percent > 0 ? '+' : '−'}${Math.abs(percent)}%)`),
      );
    };
    return h('td', { class: 'change' },
      amount(),
      crossed && h('div', { class: `crossed ${crossed === 'back' ? 'is-back' : 'is-out'}` }, t(`crossed_${crossed}`)),
      limitsDiffer && h('div', { class: 'limits muted' }, t('limitsDiffer')),
    );
  };

  function row(test) {
    const name = CATALOG[test.id][language];
    const expanded = open.has(test.id);
    const toggle = h('button', {
      class: 'test-name',
      'aria-expanded': String(expanded),
      onclick: () => {
        if (!open.delete(test.id)) open.add(test.id);
        draw();
        body.querySelector(`[data-test="${test.id}"]`)?.focus();
      },
      'data-test': test.id,
    }, name);
    const m = test.current;
    const cells = test.sides
      ? [h('td', {}, toggle), test.sides.map(side), test.change && changeCell(test.change)]
      : [
          h('td', {}, toggle),
          h('td', { class: 'value' }, `${shown(m)} ${unit(m)}`, flag(m)),
          h('td', { class: 'gauge-cell' }, gauge(m, `${name}: ${shown(m)}, ${t('limits')} ${limitText(m.limits)}`)),
          h('td', { class: 'spark-cell' }, sparkline(test.series)),
          only === null && h('td', { class: 'date-cell muted' }, formatDate(m.date)),
        ];
    const columns = test.sides ? (test.change ? 4 : 3) : only === null ? 5 : 4;
    return [
      // In a comparison each side is marked on its own, not the whole row.
      h('tr', { class: test.out && !test.sides ? 'is-out' : null }, cells),
      expanded && h('tr', { class: 'detail' }, h('td', { colspan: columns }, detail(test, history, choice, changeTest, showMedication ? events : [], other === null ? [] : pair().map((r) => r.collectedOn)))),
    ];
  }

  // Older report on the left, whichever picker chose it.
  const pair = () => history.reports.filter((r) => r.id === only || r.id === other);

  const heading = (withChange) =>
    other !== null
      ? h('tr', {}, h('th', {}, t('testName')), pair().map((r) => h('th', {}, label(r))), withChange && h('th', {}, t('change')))
      : h('tr', {},
          h('th', {}, t('testName')), h('th', {}, t(only === null ? 'latest' : 'value')), h('th', {}, t('position')),
          h('th', { class: 'spark-cell' }, t('trend')), only === null && h('th', { class: 'date-cell' }, t('date')),
        );

  const sheet = (list, withChange = true) =>
    h('div', { class: 'sheet' },
      h('table', { class: other === null ? 'overview' : 'comparison' },
        h('thead', {}, heading(withChange)),
        h('tbody', {}, list.map(row)),
      ),
    );

  // Tests with nothing to compare against, folded away so they do not pad the comparison.
  const singles = (list) => {
    const section = h('details', { class: 'singles', ontoggle: () => (singlesOpen = section.open) },
      h('summary', {}, t('onlyInOne', { count: list.length })),
      sheet(groupTests(list).flatMap(([, tests]) => tests), false),
    );
    section.open = singlesOpen;
    return section;
  };

  function between() {
    const [older, newer] = pair();
    const { unit: each, count: n } = timeBetween(older.collectedOn, newer.collectedOn);
    return h('div', { class: 'row between' },
      h('p', {}, t(`between_${each}`, { count: n, from: formatDate(older.collectedOn), to: formatDate(newer.collectedOn) })),
      h('button', { onclick: () => window.print() }, t('print')),
    );
  }

  function draw() {
    const comparing = other !== null;
    const built = comparing
      ? compareReports(buildTests(history, choice, flagFor), pair().map((r) => r.id))
      : buildTests(history, choice, flagFor, only);
    const tests = built.filter((test) => (!onlyOut || test.out) && (!comparing || !onlyCrossed || test.change?.crossed));
    const main = comparing ? tests.filter((test) => test.change) : tests;
    const single = comparing ? tests.filter((test) => !test.change) : [];
    body.replaceChildren(
      // Counted before the filters, so ticking one does not change the totals.
      ...(comparing ? [between(), h('p', { class: 'tally' }, t('tally', countCrossings(built)))] : []),
      ...groupTests(main).flatMap(([group, list]) => [h('h2', {}, t(group)), sheet(list)]),
      ...(single.length > 0 ? [singles(single)] : []),
    );
    if (tests.length === 0) body.append(h('p', {}, t(comparing && onlyCrossed ? 'nothingCrossed' : 'allInRange')));
  }

  const labs = [...new Set(history.references.map((r) => r.lab))];
  const select = h('select', { onchange: () => { choice = { ...choice, default: select.value }; save(); } },
    h('option', { value: 'report' }, t('ownLimits')),
    labs.map((lab) => h('option', { value: `lab:${lab}` }, t('labLimits', { lab: LABS[lab] }))),
  );
  select.value = choice.default;
  const named = history.reports.map((r) =>
    `${formatDate(r.collectedOn)} · ${LABS[r.lab]}${r.earlier ? ` · ${t('earlierValues')}` : ''}`);
  // Entries of earlier values are not counted as reports.
  const count = history.reports.filter((r) => !r.earlier).length;
  // Two reports of one day and lab are told apart by their file.
  function label(report) {
    const i = history.reports.indexOf(report);
    return named.indexOf(named[i]) === named.lastIndexOf(named[i]) ? named[i] : `${named[i]} · ${report.fileName}`;
  }
  // Newest first.
  const reportOptions = () => history.reports.map((r) => h('option', { value: r.id }, label(r))).reverse();
  const picker = h('select', {
    onchange: () => {
      only = Number(picker.value) || null;
      if (only === null || other === only) other = null;
      choose();
    },
  }, h('option', { value: '' }, t('latestAll')), reportOptions());
  const against = h('select', {
    onchange: () => {
      other = Number(against.value) || null;
      // Comparing from the latest of everything starts from the newest other report.
      if (other !== null && only === null) only = history.reports.findLast((r) => r.id !== other).id;
      choose();
    },
  }, h('option', { value: '' }, t('nothing')), reportOptions());
  const crossedOnly = h('label', { class: 'inline' },
    h('input', { type: 'checkbox', onchange: (e) => { onlyCrossed = e.target.checked; draw(); } }), t('onlyCrossed'));
  const showChoice = () => {
    crossedOnly.hidden = other === null;
    picker.value = only ?? '';
    against.value = other ?? '';
    for (const option of against.options) option.disabled = option.value !== '' && Number(option.value) === only;
  };
  function choose() {
    showChoice();
    // Kept in the address without a `hashchange`, so open rows stay open.
    window.history.replaceState(null, '', ['#/results', only, other].filter(Boolean).join('/'));
    draw();
  }
  showChoice();
  const first = history.reports[0].collectedOn;
  const last = history.reports.at(-1).collectedOn;
  draw();
  return [
    h('h1', {}, history.person.name),
    h('p', { class: 'muted' }, history.reports.length === 1
      ? t('summaryOne', { from: formatDate(first) })
      : t('summary', { count, from: formatDate(first), to: formatDate(last) })),
    h('div', { class: 'row' },
      h('label', {}, t('show'), picker),
      history.reports.length > 1 && h('label', {}, t('compareWith'), against),
      h('label', {}, t('limits'), select),
      h('label', { class: 'inline' }, h('input', { type: 'checkbox', onchange: (e) => { onlyOut = e.target.checked; draw(); } }), t('onlyOut')),
      crossedOnly,
      events.length > 0 && h('label', { class: 'inline' },
        h('input', { type: 'checkbox', onchange: (e) => { showMedication = e.target.checked; draw(); } }), t('showMedication')),
    ),
    body,
  ];
}
