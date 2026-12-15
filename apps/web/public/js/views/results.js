import { api } from '../api.js';
import { chart } from '../chart.js';
import { h } from '../dom.js';
import { formatDate, formatNumber, language, t } from '../i18n.js';
import { gauge, sparkline } from '../marks.js';
import { buildTests, groupTests, LABS } from '../model.js';
import { CATALOG } from '../../shared/catalog.js';
import { flagFor } from '../../shared/engine.js';

const shown = (m) => `${m.comparator ?? ''}${typeof m.value === 'number' ? formatNumber(m.value) : m.value}`;
// A word such as "Negativo" takes no unit.
const unit = (m) => (typeof m.value === 'number' ? (m.unit ?? '') : '');

function limitText({ low, high }) {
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

function detail(test, history, choice, change) {
  const name = CATALOG[test.id][language];
  const ranges = history.references.filter((r) => r.test === test.id);
  const select = h('select', { onchange: () => change(test.id, select.value) },
    h('option', { value: '' }, t('followPage')),
    h('option', { value: 'report' }, t('ownLimits')),
    ranges.map((r) => h('option', { value: `range:${r.id}` }, `${LABS[r.lab]}: ${limitText(r)} ${r.unit ?? ''} (${formatDate(r.lastSeen)})`)),
  );
  select.value = choice.tests[test.id] ?? '';
  return [
    test.series.length > 0 && chart(test.series, name),
    test.mixedUnits && h('p', { class: 'muted' }, t('otherUnit')),
    ranges.length > 0 && h('label', {}, t('limitsForTest'), select),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, t('date')), h('th', {}, t('lab')), h('th', {}, t('value')), h('th', {}, t('limits')))),
      h('tbody', {}, [...test.measurements].reverse().map((m) =>
        h('tr', { class: m.flag === 'high' || m.flag === 'low' ? 'is-out' : null },
          h('td', {}, formatDate(m.date)),
          h('td', {}, LABS[m.lab]),
          h('td', { class: 'value' }, `${shown(m)} ${unit(m)}`, flag(m)),
          h('td', {}, limitText(m.limits), m.limits.fallback && ` (${t('fallback')})`),
        ),
      )),
    ),
  ];
}

export async function resultsView({ person, goAdd, reportId }) {
  if (!person) {
    return [h('h1', {}, t('results')), h('p', {}, t('noResults')), h('button', { class: 'primary', onclick: goAdd }, t('addReports'))];
  }
  const history = await api('GET', `/people/${person.id}/history`);
  if (history.reports.length === 0) {
    return [h('h1', {}, history.person.name), h('p', {}, t('noResults')), h('button', { class: 'primary', onclick: goAdd }, t('addReports'))];
  }

  let choice = history.person.referenceChoice;
  let onlyOut = false;
  // An address kept from another person, or from a deleted report, shows the latest instead.
  let only = history.reports.some((r) => r.id === reportId) ? reportId : null;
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

  function row(test) {
    const name = CATALOG[test.id][language];
    const m = test.current;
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
    return [
      h('tr', { class: test.out ? 'is-out' : null },
        h('td', {}, toggle),
        h('td', { class: 'value' }, `${shown(m)} ${unit(m)}`, flag(m)),
        h('td', { class: 'gauge-cell' }, gauge(m, `${name}: ${shown(m)}, ${t('limits')} ${limitText(m.limits)}`)),
        h('td', { class: 'spark-cell' }, sparkline(test.series)),
        only === null && h('td', { class: 'date-cell muted' }, formatDate(m.date)),
      ),
      expanded && h('tr', { class: 'detail' }, h('td', { colspan: only === null ? 5 : 4 }, detail(test, history, choice, changeTest))),
    ];
  }

  function draw() {
    const tests = buildTests(history, choice, flagFor, only).filter((test) => !onlyOut || test.out);
    body.replaceChildren(
      ...groupTests(tests).flatMap(([group, list]) => [
        h('h2', {}, t(group)),
        h('div', { class: 'sheet' },
          h('table', { class: 'overview' },
            h('thead', {}, h('tr', {},
              h('th', {}, t('testName')), h('th', {}, t(only === null ? 'latest' : 'value')), h('th', {}, t('position')),
              h('th', { class: 'spark-cell' }, t('trend')), only === null && h('th', { class: 'date-cell' }, t('date')),
            )),
            h('tbody', {}, list.map(row)),
          ),
        ),
      ]),
    );
    if (tests.length === 0) body.append(h('p', {}, t('allInRange')));
  }

  const labs = [...new Set(history.references.map((r) => r.lab))];
  const select = h('select', { onchange: () => { choice = { ...choice, default: select.value }; save(); } },
    h('option', { value: 'report' }, t('ownLimits')),
    labs.map((lab) => h('option', { value: `lab:${lab}` }, t('labLimits', { lab: LABS[lab] }))),
  );
  select.value = choice.default;
  const named = history.reports.map((r) => `${formatDate(r.collectedOn)} · ${LABS[r.lab]}`);
  const picker = h('select', {
    onchange: () => {
      only = Number(picker.value) || null;
      // Kept in the address without a `hashchange`, so open rows stay open.
      window.history.replaceState(null, '', only === null ? '#/results' : `#/results/${only}`);
      draw();
    },
  },
    h('option', { value: '' }, t('latestAll')),
    // Newest first. Two reports of one day and lab are told apart by their file.
    history.reports.map((r, i) =>
      h('option', { value: r.id }, named.indexOf(named[i]) === named.lastIndexOf(named[i]) ? named[i] : `${named[i]} · ${r.fileName}`),
    ).reverse(),
  );
  picker.value = only ?? '';
  const first = history.reports[0].collectedOn;
  const last = history.reports.at(-1).collectedOn;
  draw();
  return [
    h('h1', {}, history.person.name),
    h('p', { class: 'muted' }, history.reports.length === 1
      ? t('summaryOne', { from: formatDate(first) })
      : t('summary', { count: history.reports.length, from: formatDate(first), to: formatDate(last) })),
    h('div', { class: 'row' },
      h('label', {}, t('show'), picker),
      h('label', {}, t('compareWith'), select),
      h('label', { class: 'inline' }, h('input', { type: 'checkbox', onchange: (e) => { onlyOut = e.target.checked; draw(); } }), t('onlyOut')),
    ),
    body,
  ];
}
