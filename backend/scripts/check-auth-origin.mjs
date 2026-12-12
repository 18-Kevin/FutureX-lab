import { getPublicOrigin } from '../config/origin.mjs';

const [candidate, alias] = process.argv.slice(2);
if (!candidate) {
  console.error('Usage: node backend/scripts/check-auth-origin.mjs https://canonical.example [https://legacy.example]');
  process.exit(1);
}

const getOrigin = value => getPublicOrigin({ NODE_ENV: 'production', FRONTEND_URL: value });
const origin = getOrigin(candidate);
const expectedCommit = process.env.FUTUREX_EXPECTED_COMMIT;
if (expectedCommit && !/^[a-f0-9]{40}$/.test(expectedCommit)) {
  throw new Error('FUTUREX_EXPECTED_COMMIT must be a full lowercase Git SHA.');
}

async function read(host, route) {
  return fetch(host + route, { redirect: 'manual', signal: AbortSignal.timeout(25000) });
}

const checks = new Map([
  ['/sign-in', async response => response.ok && response.headers.get('content-type')?.includes('text/html')],
  ['/register', async response => response.ok && response.headers.get('content-type')?.includes('text/html')],
  ['/verify-email', async response => response.ok && response.headers.get('cache-control') === 'no-store'],
  ['/reset-password', async response => response.ok && response.headers.get('cache-control') === 'no-store'],
  ['/api/auth/me', async response => response.ok && (await response.json()).user === null],
  ['/api/csrf', async response => response.ok && response.headers.getSetCookie().some(cookie =>
    /^fx_csrf=/.test(cookie) && /; Secure/i.test(cookie) && /; SameSite=Lax/i.test(cookie) &&
    !/; Domain=/i.test(cookie))],
  ['/api/health', async response => {
    if (!response.ok) return false;
    const health = await response.json();
    return health.status === 'ok' && health.publicOrigin === origin && health.emailConfigured === true &&
      (!expectedCommit || (health.storage === 'postgres' && health.checks?.storage?.ok === true &&
        health.checks.storage.tlsVerified === true &&
        health.release?.commit === expectedCommit));
  }]
]);

if (expectedCommit) {
  checks.set('/blogs.html', async response => response.status === 303 &&
    response.headers.get('location') === '/changelog');
  checks.set('/api/version', async response => {
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false;
    const version = await response.json();
    return version.commit === expectedCommit && version.staging === false && version.channel === 'public-beta' && Boolean(version.appVersion);
  });
}

async function check(host, route, predicate) {
  try {
    const response = await read(host, route);
    const ok = await predicate(response);
    if (!response.bodyUsed) await response.body?.cancel();
    console.log(`${ok ? 'PASS' : 'FAIL'} ${host}${route.split('?')[0]} HTTP ${response.status}`);
    return Boolean(ok);
  } catch {
    console.log(`FAIL ${host}${route.split('?')[0]} no usable response`);
    return false;
  }
}

const results = await Promise.all([...checks].map(([route, predicate]) => check(origin, route, predicate)));
if (alias) {
  const legacy = getOrigin(alias);
  const marker = '/verify-email?token=futurex-release-check';
  const routes = ['/', '/privacy.html', '/terms.html', '/blogs.html', marker];
  results.push(...await Promise.all(routes.map(route => check(legacy, route, async response =>
    response.status === 303 && response.headers.get('location') === origin + route))));
}
if (results.some(ok => !ok)) process.exitCode = 1;
