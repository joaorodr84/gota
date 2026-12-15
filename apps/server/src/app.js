import { clientAddressReader } from './client-address.js';
import { HttpError, send } from './http.js';
import { authRoutes, currentUser } from './routes/auth.js';
import { medicationRoutes } from './routes/medication.js';
import { peopleRoutes } from './routes/people.js';
import { reportRoutes } from './routes/reports.js';
import { loadStatic } from './static.js';

const SECURITY_HEADERS = {
  // Nothing from other origins: health data must not leak through a script, font or image.
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
};

// Longer than a healthy query takes, shorter than a platform waits before it gives up on a check.
const HEALTH_TIMEOUT_MS = 2000;

export async function createApp({ pool, fileKey, allowedHosts, secureCookies = false, requireTotp = false, environment = 'production', trustedProxies = [], log = console.error }) {
  const options = { pool, fileKey, secureCookies, requireTotp, environment, clientAddress: clientAddressReader(trustedProxies) };
  const routes = [...authRoutes(options), ...peopleRoutes(options), ...reportRoutes(options), ...medicationRoutes(options)].map(
    ([method, pattern, handler, flags = {}]) => ({
      method,
      handler,
      flags,
      pattern: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>\\d{1,15})')}$`),
    }),
  );
  const files = await loadStatic();

  // True only when the database answers in time. The reason it fails is never sent: the answer
  // is for a machine, and a stranger reading it should learn nothing.
  async function databaseAnswers() {
    let timer;
    try {
      await Promise.race([
        pool.query('select 1'),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), HEALTH_TIMEOUT_MS);
        }),
      ]);
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function handle(request, response) {
    // Before the Host check on purpose: Docker and the platform probe by container address, which
    // is not a public name. It is safe because it reads nothing and answers with no body.
    if (request.url === '/health' && (request.method === 'GET' || request.method === 'HEAD')) {
      return send(response, (await databaseAnswers()) ? 200 : 503);
    }
    // A website that points its own name at this machine sends that name here.
    if (!allowedHosts.includes(request.headers.host)) throw new HttpError(421, 'wrong_host');
    const url = new URL(request.url, 'http://localhost');

    if (!url.pathname.startsWith('/api/')) {
      const file = request.method === 'GET' && files.get(url.pathname);
      if (!file) throw new HttpError(404, 'not_found');
      return send(response, 200, file.body, { 'content-type': file.type, 'cache-control': 'no-cache' });
    }

    // Another site cannot add this header without a permission this server never gives.
    if (request.method !== 'GET' && request.headers['x-gota'] !== '1') throw new HttpError(403, 'forbidden');

    for (const route of routes) {
      const match = route.method === request.method && route.pattern.exec(url.pathname);
      if (!match) continue;
      const user = route.flags.public ? null : await currentUser(pool, request);
      if (!route.flags.public && !user) throw new HttpError(401, 'sign_in');
      return route.handler({ request, response, url, user, params: match.groups ?? {} });
    }
    throw new HttpError(404, 'not_found');
  }

  return (request, response) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
    handle(request, response).catch((error) => {
      if (error instanceof HttpError) {
        // An upload refused half way is still arriving: close instead of reading it.
        const headers = request.complete ? {} : { connection: 'close' };
        return send(response, error.status, { error: error.code, ...error.extra }, { ...headers, ...error.headers });
      }
      // The message only: request bodies and query values can hold health data.
      log(`${request.method} failed: ${error.code ?? error.name}`);
      if (!response.headersSent) send(response, 500, { error: 'server_error' });
    });
  };
}
