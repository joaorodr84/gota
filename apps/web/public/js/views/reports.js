import { api } from '../api.js';
import { h } from '../dom.js';
import { formatDate, t } from '../i18n.js';
import { LABS, previousReport } from '../model.js';

export async function reportsView({ person, reload }) {
  if (!person) return [h('h1', {}, t('reports')), h('p', {}, t('noPeople'))];
  const { reports } = await api('GET', `/people/${person.id}/history`);
  const rows = [...reports].reverse().map((report) =>
    h('tr', {},
      h('td', {}, formatDate(report.collectedOn)),
      h('td', {}, LABS[report.lab]),
      h('td', { 'data-label': t('doctor') }, report.requestedBy ?? ''),
      h('td', {}, report.fileName, report.imported && h('div', { class: 'muted' }, t(report.earlier ? 'earlierValues' : 'imported')), report.notes.map((note) => h('div', { class: 'muted' }, note))),
      h('td', {},
        h('div', { class: 'row' },
          h('a', { class: 'button', href: `#/results/${report.id}` }, t('viewReport')),
          !report.earlier && previousReport(reports, report.id) &&
            h('a', { class: 'button', href: `#/results/${report.id}/${previousReport(reports, report.id).id}` }, t('whatChanged')),
          !report.imported && h('a', { class: 'button', href: `/api/reports/${report.id}/file` }, t('download')),
          h('button', {
            class: 'danger',
            onclick: async () => {
              if (!confirm(t('confirmDeleteReport', { date: formatDate(report.collectedOn) }))) return;
              await api('DELETE', `/reports/${report.id}`);
              reload();
            },
          }, t('delete')),
        ),
      ),
    ),
  );
  return [
    h('h1', {}, t('reports')),
    h('p', { class: 'muted' }, person.name),
    reports.length === 0
      ? h('p', {}, t('noResults'))
      : h('div', { class: 'sheet' }, h('table', { class: 'cards' },
          h('thead', {}, h('tr', {}, ['date', 'lab', 'doctor', 'file'].map((key) => h('th', {}, t(key))), h('th', {}))),
          h('tbody', {}, rows),
        )),
    h('p', {}, h('a', { class: 'button', href: `/api/people/${person.id}/export` }, t('exportData'))),
  ];
}
