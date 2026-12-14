// A fixed list of what can be served, so no request path ever becomes a file path.
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

export async function loadStatic() {
  const files = new Map();
  const add = async (url, file) => {
    const type = TYPES[path.extname(file)];
    if (type) files.set(url, { type: `${type}${type.startsWith('text') ? '; charset=utf-8' : ''}`, body: await readFile(file) });
  };

  // Not URL.pathname: on Windows it gives "/c:/...", which cannot be opened, and it leaves spaces as %20.
  const web = fileURLToPath(new URL('../../web/public/', import.meta.url));
  for (const entry of await readdir(web, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    await add(`/${path.relative(web, file).split(path.sep).join('/')}`, file);
  }
  if (files.has('/index.html')) files.set('/', files.get('/index.html'));

  // The browser applies limits with the same code and catalogue the parsers use.
  const parsers = path.dirname(require.resolve('@gota/parsers'));
  for (const name of ['catalog.js', 'engine.js', 'text.js']) await add(`/shared/${name}`, path.join(parsers, name));

  const font = path.dirname(require.resolve('@fontsource/atkinson-hyperlegible-next/package.json'));
  for (const weight of [400, 600, 800]) {
    await add(`/fonts/${weight}.woff2`, path.join(font, `files/atkinson-hyperlegible-next-latin-${weight}-normal.woff2`));
  }
  return files;
}
