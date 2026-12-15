import { h } from '../../dom.js';
import { t } from '../../i18n.js';

/** A text to read, adjust and copy elsewhere. */
export function copyBox(label) {
  const area = h('textarea', { rows: 8, 'aria-label': label, spellcheck: 'false' });
  const said = h('span', { class: 'ok', role: 'status' });
  const button = h('button', {
    type: 'button',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(area.value);
        said.textContent = t('copied');
      } catch {
        // Without clipboard access (plain HTTP on another device) the text is left selected.
        area.select();
        said.textContent = t('copyByHand');
      }
    },
  }, t('copy'));
  return {
    set: (text) => {
      area.value = text;
      area.rows = Math.min(24, text.split('\n').length + 1);
      said.textContent = '';
    },
    element: h('div', { class: 'copy' }, area, h('div', { class: 'row' }, button, said)),
  };
}
