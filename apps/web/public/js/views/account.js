import { api } from '../api.js';
import { h } from '../dom.js';
import { language, setLanguage, t } from '../i18n.js';

export function accountView({ username, redraw, signOut }) {
  const message = h('p', { role: 'status' });
  const current = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const next = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 10 });
  const select = h('select', { onchange: () => { setLanguage(select.value); redraw(); } },
    h('option', { value: 'pt' }, 'Português'),
    h('option', { value: 'en' }, 'English'),
  );
  select.value = language;
  return [
    h('h1', {}, t('account')),
    h('p', { class: 'muted' }, username),
    h('div', { class: 'panel' }, h('label', {}, t('language'), select)),
    h('form', {
      class: 'stack panel',
      onsubmit: async (event) => {
        event.preventDefault();
        try {
          await api('POST', '/password', { json: { current: current.value, next: next.value } });
          event.target.reset();
          message.className = 'ok';
          message.textContent = t('saved');
        } catch (error) {
          message.className = 'error';
          message.textContent = t(error.message);
        }
      },
    },
      h('label', {}, t('currentPassword'), current),
      h('label', {}, t('newPassword'), next),
      h('button', { class: 'primary' }, t('changePassword')),
      message,
    ),
    h('button', { onclick: signOut }, t('signOut')),
  ];
}
