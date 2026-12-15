import { api, whenSignedOut } from './api.js';
import { h, replaceWith } from './dom.js';
import { language, t } from './i18n.js';
import { accountView } from './views/account.js';
import { addView } from './views/add.js';
import { loginView } from './views/login.js';
import { medicationView } from './views/medication.js';
import { peopleView } from './views/people.js';
import { reportsView } from './views/reports.js';
import { resultsView } from './views/results.js';
import { settingsView } from './views/settings.js';

const VIEWS = { results: resultsView, reports: reportsView, add: addView, medication: medicationView, people: peopleView, settings: settingsView, account: accountView };
const root = document.getElementById('app');
const state = { username: null, theme: 'gota', people: [], personId: null, defaultPersonId: null, warnDays: 14, maxMonths: 2 };
let drawing = 0;

// "#/results/12" is the results page showing report 12; "#/results/12/7" compares it with 7.
const route = () => location.hash.slice(2).split('/');
const page = () => (route()[0] in VIEWS ? route()[0] : 'results');
// The one picked, else the account's default, else the first by name.
const find = (id) => state.people.find((p) => p.id === id);
const person = () => find(state.personId) ?? find(state.defaultPersonId) ?? state.people[0] ?? null;

// "gota" is the plain style sheet, which follows the device, so it sets no attribute.
function applyTheme(theme) {
  state.theme = theme;
  if (theme === 'gota') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

async function refreshPeople() {
  state.people = await api('GET', '/people');
}

function signedOut() {
  state.username = null;
  drawing += 1;
  // The theme belongs to the account, so nobody's is left on the sign-in screen.
  applyTheme('gota');
  document.documentElement.lang = language === 'pt' ? 'pt-PT' : 'en';
  root.replaceChildren(loginView(start));
}

async function render() {
  if (!state.username) return;
  const turn = (drawing += 1);
  const name = page();
  document.documentElement.lang = language === 'pt' ? 'pt-PT' : 'en';

  const picker = h('select', {
    'aria-label': t('person'),
    onchange: () => { state.personId = Number(picker.value); render(); },
  }, state.people.map((p) => h('option', { value: p.id }, p.name)));
  picker.value = person()?.id ?? '';

  const content = await VIEWS[name]({
    person: person(),
    tab: route()[1],
    reportId: Number(route()[1]) || null,
    otherId: Number(route()[2]) || null,
    people: state.people,
    username: state.username,
    theme: state.theme,
    defaultPersonId: state.defaultPersonId,
    setDefaultPerson: async (id) => {
      state.defaultPersonId = (await api('PATCH', '/me', { json: { defaultPersonId: id } })).defaultPersonId;
      render();
    },
    warnDays: state.warnDays,
    maxMonths: state.maxMonths,
    setReminders: async (json) => {
      const { warnDays, maxMonths } = await api('PATCH', '/me', { json });
      Object.assign(state, { warnDays, maxMonths });
    },
    setTheme: async (theme) => applyTheme((await api('PATCH', '/me', { json: { theme } })).theme),
    refreshPeople,
    selectPerson: (id) => (state.personId = id),
    reload: async () => { await refreshPeople(); render(); },
    redraw: render,
    goAdd: () => (location.hash = '#/add'),
    signOut: async () => { await api('POST', '/logout'); signedOut(); },
  });
  // A slower, older page must not replace the one asked for since.
  if (turn !== drawing) return;

  replaceWith(root,
    // Staging looks like the real thing on purpose, so it says what it is on every screen.
    state.environment === 'staging' && h('p', { class: 'environment-banner', role: 'note' }, t('stagingBanner')),
    state.alertsLate && h('p', { class: 'environment-banner', role: 'alert' }, t('alertsLate')),
    h('header', { class: 'top' },
      h('div', { class: 'top-inner' },
        h('a', { class: 'logo', href: '#/results' }, h('img', { src: '/favicon.svg', alt: '' }), 'Gota'),
        h('nav', {}, Object.keys(VIEWS).map((key) =>
          h('a', { href: `#/${key}`, 'aria-current': key === name ? 'page' : null }, t(key)))),
        state.people.length > 0 && picker,
      ),
    ),
    h('main', {}, content),
  );
  // On a phone the menus swipe: the page being shown is brought into view.
  for (const link of root.querySelectorAll('nav a[aria-current]')) link.scrollIntoView({ block: 'nearest', inline: 'center' });
}

async function start() {
  try {
    const me = await api('GET', '/me');
    state.username = me.username;
    state.environment = me.environment;
    state.alertsLate = me.alertsLate === true;
    state.defaultPersonId = me.defaultPersonId;
    state.warnDays = me.warnDays;
    state.maxMonths = me.maxMonths;
    state.personId = null;
    applyTheme(me.theme);
    await refreshPeople();
    await render();
  } catch (error) {
    if (error.status !== 401) root.replaceChildren(h('p', { class: 'error' }, t(error.message)));
  }
}

whenSignedOut(signedOut);
addEventListener('hashchange', render);
start();
