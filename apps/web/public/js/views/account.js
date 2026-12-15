import { api } from '../api.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';

export function accountView({ username, signOut }) {
  const message = h('p', { role: 'status' });
  const current = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const next = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 14 });
  return [
    h('h1', {}, t('account')),
    h('p', { class: 'muted' }, username),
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
    h('h2', {}, t('yourData')),
    h('p', {}, h('a', { class: 'button', href: '/api/me/export' }, t('exportAccount'))),
    h('p', { class: 'muted' }, t('exportAccountNote')),
    deleteForm(username),
    h('button', { onclick: signOut }, t('signOut')),
  ];
}

// Two steps the browser cannot do by accident: the name is typed and the password is asked again.
function deleteForm(username) {
  const message = h('p', { role: 'status' });
  const confirm = h('input', { autocomplete: 'off', required: true });
  const password = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  return h('form', {
    class: 'stack panel',
    onsubmit: async (event) => {
      event.preventDefault();
      try {
        await api('DELETE', '/me', { json: { confirm: confirm.value, password: password.value } });
        location.reload();
      } catch (error) {
        message.className = 'error';
        message.textContent = t(error.message);
      }
    },
  },
    h('h2', {}, t('deleteAccount')),
    h('p', {}, t('deleteAccountWarning')),
    h('label', {}, t('typeYourName', { name: username }), confirm),
    h('label', {}, t('currentPassword'), password),
    h('button', { class: 'danger' }, t('deleteAccountButton')),
    message,
  );
}
