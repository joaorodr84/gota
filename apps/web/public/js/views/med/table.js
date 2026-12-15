import { api } from '../../api.js';
import { h } from '../../dom.js';
import { saveFile } from '../../files.js';
import { t } from '../../i18n.js';
import { lastChange, tablePdf, tableRows } from '../../table-pdf.js';

export function medicationTableTab({ data, person, redraw }) {
  const rows = tableRows(data.medicines);
  const message = h('p', { class: 'error', role: 'alert' });
  const number = h('input', { value: data.healthNumber, inputmode: 'numeric' });
  number.addEventListener('change', async () => {
    try {
      await api('PUT', `/people/${person.id}/health-number`, { json: { healthNumber: number.value } });
      redraw();
    } catch (error) {
      message.textContent = t(error.message);
    }
  });
  const withNumber = h('input', { type: 'checkbox', checked: data.healthNumber !== '' });
  if (rows.length === 0) return [h('p', {}, t('noMedicines'))];

  return [
    h('div', { class: 'panel stack' },
      h('p', {}, t('tableHelp')),
      h('label', {}, t('healthNumber'), number),
      h('label', { class: 'inline' }, withNumber, t('includeHealthNumber')),
      h('button', {
        class: 'primary',
        onclick: () => {
          const pdf = tablePdf({
            personName: person.name, healthNumber: withNumber.checked ? number.value.trim() : '',
            changedOn: lastChange(data.medicines), rows,
          });
          saveFile('medicacao.pdf', 'application/pdf', pdf.bytes);
          message.textContent = pdf.pages > 1 ? t('morePages', { pages: pdf.pages }) : '';
        },
      }, t('downloadPdf')),
      message,
    ),
    // What the file will say, in Portuguese like the file.
    h('div', { class: 'sheet', lang: 'pt-PT' }, h('table', { class: 'medication' },
      h('thead', {}, h('tr', {}, ['Nome', 'Pequeno-almoço', 'Almoço', 'Lanche', 'Jantar', 'Deitar', 'Obs.'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((row) => h('tr', {},
        h('td', {}, row.name, row.brand && h('div', {}, h('strong', {}, row.brand))),
        row.span ? h('td', { colspan: 5 }, row.span) : row.slots.map((value) => h('td', {}, value)),
        h('td', {}, row.notes),
      ))),
    )),
  ];
}
