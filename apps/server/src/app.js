import { randomBytes } from 'node:crypto';
import { clientAddressReader } from './client-address.js';
import { HttpError, send } from './http.js';
import { accountRoutes } from './routes/account.js';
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
  // A page that opened this one cannot keep a handle on it.
  'cross-origin-opener-policy': 'same-origin',
};

// Longer than a healthy query takes, shorter than a platform waits before it gives up on a check.
const HEALTH_TIMEOUT_MS = 2000;

export async function createApp({ pool, fileKey, allowedHosts, secureCookies = false, requireTotp = false, environment = 'production', alertsExpected = false, trustedProxies = [], log = console.error, access = console.log }) {
  const options = { pool, fileKey, secureCookies, requireTotp, environment, alertsExpected, clientAddress: clientAddressReader(trustedProxies) };
  const routes = [...authRoutes(options), ...accountRoutes(options), ...peopleRoutes(options), ...reportRoutes(options), ...medicationRoutes(options)].map(
    ([method, pattern, handler, flags = {}]) => ({
      method,
      name: pattern,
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
      request.route = url.pathname;
      return send(response, 200, file.body, { 'content-type': file.type, 'cache-control': 'no-cache' });
    }

    // Another site cannot add this header without a permission this server never gives.
    if (request.method !== 'GET' && request.headers['x-gota'] !== '1') throw new HttpError(403, 'forbidden');

    for (const route of routes) {
      const match = route.method === request.method && route.pattern.exec(url.pathname);
      if (!match) continue;
      // The pattern, with :id in it, never the path: what a request was about stays out of the log.
      request.route = `${route.method} ${route.name}`;
      const user = route.flags.public ? null : await currentUser(pool, request);
      if (!route.flags.public && !user) throw new HttpError(401, 'sign_in');
      return route.handler({ request, response, url, user, params: match.groups ?? {} });
    }
    throw new HttpError(404, 'not_found');
  }

  return (request, response) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
    // Said back to the browser too, so a person can quote it and the line can be found.
    const id = randomBytes(6).toString('hex');
    response.setHeader('x-request-id', id);
    const started = process.hrtime.bigint();
    // The only thing logged about a request. What is left out is the point (docs/monitoring.md): the
    // path and its ids, the query, every header, every body, user names, file names, the address.
    response.on('close', () => {
      if (request.url === '/health') return;
      const line = {
        t: new Date().toISOString(),
        id,
        method: request.method,
        route: request.route ?? 'unmatched',
        status: response.statusCode,
        ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
      };
      if (response.logError) line.error = response.logError;
      if (!response.writableFinished) line.aborted = true;
      access(JSON.stringify(line));
    });
    handle(request, response).catch((error) => {
      response.logError = error.code ?? error.name;
      if (error instanceof HttpError) {
        // An upload refused half way is still arriving: close instead of reading it.
        const headers = request.complete ? {} : { connection: 'close' };
        return send(response, error.status, { error: error.code, ...error.extra }, { ...headers, ...error.headers });
      }
      // The message only: request bodies and query values can hold health data.
      log(JSON.stringify({ t: new Date().toISOString(), id, method: request.method, route: request.route ?? 'unmatched', failed: error.code ?? error.name }));
      if (!response.headersSent) send(response, 500, { error: 'server_error' });
    });
  };
}
