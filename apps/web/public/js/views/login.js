import { api } from '../api.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';

export function loginView(onSignedIn) {
  const message = h('p', { class: 'error', role: 'alert' });
  const username = h('input', { name: 'username', autocomplete: 'username', required: true });
  const password = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  // Shown only after the server says the password was right and a code is needed.
  const code = h('input', { name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric' });
  const codeRow = h('label', { hidden: true }, t('authCode'), code);
  const form = h('form', {
    class: 'stack',
    onsubmit: async (event) => {
      event.preventDefault();
      message.textContent = '';
      try {
        await api('POST', '/login', { json: { username: username.value, password: password.value, code: code.value } });
        onSignedIn();
      } catch (error) {
        message.textContent = t(error.message);
        if (error.message === 'code_needed' || error.message === 'wrong_code') {
          codeRow.hidden = false;
          code.value = '';
          code.focus();
        } else {
          password.value = '';
        }
      }
    },
  },
    h('label', {}, t('username'), username),
    h('label', {}, t('password'), password),
    codeRow,
    h('button', { class: 'primary' }, t('signIn')),
    message,
  );
  return h('div', { class: 'login' },
    h('div', { class: 'panel' },
      h('div', { class: 'logo' }, h('img', { src: '/favicon.svg', alt: '' }), 'Gota'),
      h('p', { class: 'muted' }, t('tagline')),
      form,
    ),
  );
}
