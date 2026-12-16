// Renders the real pages in a DOM (jsdom) with the API answered from here, and looks at what the
// page says. It exists because "falsefalse" was printed above the menu of every page (GOTA-88) and
// nothing that ran in `npm test` could see it: the other web tests have no DOM.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

// The pages import the catalogue as /shared/..., which only the server knows about.
register('./shared-loader.mjs', import.meta.url);

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const PERSON = { id: 1, name: 'Pessoa Exemplo', birthDate: '1980-01-02', beneficiaryNumber: null, referenceChoice: { default: 'report', tests: {} } };
// Words that mean a value was printed where a piece of the page was meant to be.
// Not as whole words: a skipped piece is printed with the text after it glued on ("falsefalseGota"),
// and no word of the pages contains any of these.
const STRAY = /false|true|undefined|null|NaN|\[object /;

function answer(me) {
  return (path) => {
    if (path === '/api/me') return me;
    if (path === '/api/people') return [PERSON];
    if (/^\/api\/people\/1\/history/.test(path)) return { person: PERSON, reports: [], results: [], references: [] };
    if (/^\/api\/people\/1\/medication/.test(path)) return { healthNumber: '', medicines: [], prescriptions: [], visits: [] };
    return {};
  };
}

/** Loads the app as a browser would, signed in, and returns what each page shows. */
async function pages(me) {
  const dom = new JSDOM(html, { url: 'http://gota.test/#/results', pretendToBeVisual: true });
  const { window } = dom;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const seen = [];
  const reply = answer(me);
  const fetch = async (url, options = {}) => {
    seen.push(`${options.method ?? 'GET'} ${url}`);
    const body = reply(String(url));
    return { ok: true, status: 200, json: async () => body };
  };
  // The modules read these as globals, as they do in a browser.
  const globals = {
    window, document: window.document, location: window.location, navigator: window.navigator,
    fetch, addEventListener: (...args) => window.addEventListener(...args), localStorage: window.localStorage,
    Node: window.Node, HTMLElement: window.HTMLElement, Element: window.Element, FormData: window.FormData,
  };
  // defineProperty, not assignment: Node has its own read-only `navigator`.
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  await import(`../public/js/main.js?render=${Math.random()}`);
  const out = {};
  const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
  for (const name of ['results', 'reports', 'add', 'medication', 'people', 'settings', 'account']) {
    window.location.hash = `#/${name}`;
    await settle();
    out[name] = window.document.getElementById("app").textContent;
  }
  return { out, document: window.document, seen };
}

const ME = { username: 'ana', theme: 'gota', environment: 'production', defaultPersonId: 1, warnDays: 14, maxMonths: 2 };

test('no page prints a stray false, true, null, undefined or [object]', async () => {
  const { out } = await pages(ME);
  for (const [name, text] of Object.entries(out)) {
    assert.ok(text.length > 20, `${name} drew nothing`);
    assert.doesNotMatch(text, STRAY, `${name}: ${text.slice(0, 160)}`);
  }
});

test('the banners are shown when they apply, and leave nothing behind when they do not', async () => {
  const none = await pages(ME);
  assert.equal(none.document.querySelectorAll('.environment-banner').length, 0);
  const both = await pages({ ...ME, environment: 'staging', alertsLate: true });
  assert.equal(both.document.querySelectorAll('.environment-banner').length, 2);
  assert.doesNotMatch(both.out.results, STRAY);
});

test('the menu has every page and marks the one shown', async () => {
  const { document } = await pages(ME);
  assert.equal(document.querySelectorAll('nav a').length, 7);
  assert.equal(document.querySelectorAll('nav a[aria-current]').length, 1);
  assert.ok(document.querySelector('header select'), 'the person picker is there');
});
