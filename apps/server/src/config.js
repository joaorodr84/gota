import { environmentFrom } from './environment.js';

export function loadConfig(env = process.env) {
  const missing = ['DATABASE_URL', 'GOTA_FILE_KEY'].filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`Missing ${missing.join(' and ')}. Run "npm run setup" first.`);
  if (!/^[0-9a-f]{64}$/i.test(env.GOTA_FILE_KEY)) throw new Error('GOTA_FILE_KEY must be 64 hex characters.');
  const port = Number(env.PORT ?? 6074);
  const host = env.HOST ?? '127.0.0.1';
  return {
    databaseUrl: env.DATABASE_URL,
    fileKey: Buffer.from(env.GOTA_FILE_KEY, 'hex'),
    port,
    host,
    allowedHosts: env.GOTA_ALLOWED_HOSTS?.split(',').map((h) => h.trim()) ?? [`localhost:${port}`, `127.0.0.1:${port}`],
    secureCookies: env.GOTA_SECURE_COOKIES === '1',
    // development, staging or production. Staging holds invented data only (docs/staging.md).
    environment: environmentFrom(env),
    // Who is mailed by "npm run alerts -- --all" ("user=address,user=address"). Empty: no alerts are expected.
    alertTo: env.GOTA_ALERT_TO ?? '',
    // Every account needs a second factor to sign in. Off on a laptop, on in docker-compose.prod.yml.
    requireTotp: env.GOTA_REQUIRE_TOTP === '1',
    // Where X-Forwarded-For may be believed from. Empty (the default) means nowhere.
    trustedProxies: env.GOTA_TRUSTED_PROXIES?.split(',').map((p) => p.trim()).filter(Boolean) ?? [],
  };
}
