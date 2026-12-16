// In the browser the server serves the parsers' catalogue, engine and text helpers under /shared/
// (apps/server/src/static.js). Here the pages are imported from disk, so those paths are sent to the
// same files in the parsers package.
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const parsers = path.dirname(createRequire(import.meta.url).resolve('@gota/parsers'));

export async function resolve(specifier, context, next) {
  const shared = /\/shared\/(catalog|engine|text)\.js$/.exec(specifier);
  if (shared) return next(pathToFileURL(path.join(parsers, `${shared[1]}.js`)).href, context);
  return next(specifier, context);
}
