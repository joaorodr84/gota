import { h } from '../dom.js';
import { language, setLanguage, t } from '../i18n.js';

const select = (options, value, onchange) => {
  const element = h('select', { onchange: () => onchange(element) },
    options.map(([key, label]) => h('option', { value: key }, label)));
  element.value = value;
  return element;
};

export function settingsView({ theme, setTheme, redraw, warnDays, maxMonths, setReminders }) {
  const message = h('p', { class: 'error', role: 'alert' });
  const themes = select(
    [['gota', t('themeGota')], ['dark', t('themeDark')], ['light', t('themeLight')]],
    theme,
    async (element) => {
      message.textContent = '';
      try {
        await setTheme(element.value);
        theme = element.value;
      } catch (error) {
        // The screen keeps saying what is saved.
        element.value = theme;
        message.textContent = t(error.message);
      }
    },
  );
  const languages = select([['pt', 'Português'], ['en', 'English']], language, (element) => {
    setLanguage(element.value);
    redraw();
  });
  const setting = (field, value, min, max) => {
    const input = h('input', { type: 'number', min, max, step: 1, value });
    input.addEventListener('change', async () => {
      message.textContent = '';
      try {
        await setReminders({ [field]: Number(input.value) });
      } catch (error) {
        message.textContent = t(error.message);
      }
    });
    return input;
  };
  return [
    h('h1', {}, t('settings')),
    h('div', { class: 'panel stack' },
      h('label', {}, t('theme'), themes),
      h('label', {}, t('language'), languages),
      h('label', {}, t('warnDays'), setting('warnDays', warnDays, 0, 90)),
      h('label', {}, t('maxMonths'), setting('maxMonths', maxMonths, 1, 12)),
      message,
    ),
  ];
}
