import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { ENGINE_VERSION } from '../../shared/detection/index.mjs';

const BACKEND = path.resolve(import.meta.dirname, '..');
const PORT = 4600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-test-'));
const DB_PATH = path.join(TMP, 'database.json');
const PASSWORD = 'TestPassword1';
const POSTGRES_TEST_URL = process.env.FUTUREX_TEST_POSTGRES_URL;
const driver = POSTGRES_TEST_URL ? 'postgres' : 'json';
let postgres;

let server = null;
let guideProvider;
let providerOutput = '3';
const providerRequests = [];

class Jar {
  constructor() {
    this.cookies = new Map();
  }

  absorb(response) {
    const lines = response.headers.getSetCookie?.() || [];
    for (const line of lines) {
      const pair = line.split(';')[0];
      const index = pair.indexOf('=');
      if (index === -1) continue;
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  get(name) {
    return this.cookies.get(name) || '';
  }

  header() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }
}

async function request(jar, route, options = {}) {
  const { method = 'GET', body, csrf = true, bearer = null, headers = {} } = options;
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(csrf && jar && !['GET', 'HEAD', 'OPTIONS'].includes(method)
        ? { 'X-CSRF-Token': jar.get('fx_csrf') }
        : {}),
      ...(jar ? { Cookie: jar.header() } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  jar?.absorb(response);
  return response;
}

async function json(response) {
  return response.json().catch(() => ({}));
}

async function bootstrap(jar) {
  const response = await request(jar, '/api/csrf');
  assert.equal(response.status, 200);
  const data = await json(response);
  assert.ok(data.csrfToken);
  assert.ok(jar.get('fx_csrf'));
  return data.csrfToken;
}

function waitForServer() {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 20_000) {
        clearInterval(timer);
        reject(new Error('Server did not become healthy in time.'));
        return;
      }
      try {
        const response = await fetch(`${BASE}/api/health`);
        if (response.ok) {
          clearInterval(timer);
          resolve();
        }
      } catch {
        // Keep waiting.
      }
    }, 200);
  });
}

before(async () => {
  if (POSTGRES_TEST_URL) {
    const url = new URL(POSTGRES_TEST_URL);
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
      'use an isolated local PostgreSQL instance for integration tests');
    assert.match(url.pathname, /_test$/, 'the integration database name must end in _test');
    postgres = new pg.Pool({ connectionString: POSTGRES_TEST_URL });
    const check = await postgres.query("SELECT to_regclass('public.fx_records') AS records");
    assert.equal(check.rows[0].records, null, 'use a fresh integration database');
  }
  if (!POSTGRES_TEST_URL) {
    fs.writeFileSync(DB_PATH, JSON.stringify({
      users: [{ _id: 'usr_archive_fixture', name: 'Archive Owner', email: 'archive@test.local',
        passwordHash: await bcrypt.hash(PASSWORD, 4), isVerified: true }],
      analyses: [{ id: 'ana_archive_fixture', userId: 'usr_archive_fixture', type: 'authenticity',
        title: 'Archived image assessment', score: 90, confidence: 'low', summary: 'Original saved text',
        signals: [], takeaways: [], createdAt: '2026-01-01T00:00:00Z' }]
    }));
  }
  guideProvider = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    providerRequests.push(JSON.parse(body));
    if (providerOutput === 'timeout') return;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: { content: providerOutput } }));
  });
  await new Promise((resolve) => guideProvider.listen(0, '127.0.0.1', resolve));
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: BACKEND,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(PORT),
      FRONTEND_URL: BASE,
      JWT_SECRET: 'futurex-integration-test-secret-do-not-use-in-production',
      DATABASE_PATH: DB_PATH,
      DB_DRIVER: driver,
      DATABASE_URL: POSTGRES_TEST_URL || '',
      PGSSL: 'false',
      AI_PROVIDER: 'ollama',
      OLLAMA_URL: `http://127.0.0.1:${guideProvider.address().port}`,
      AI_TIMEOUT_MS: '400',
      EMAIL_SERVICE: '',
      EMAIL_USER: '',
      EMAIL_PASSWORD: '',
      EMAIL_FROM: '',
      SMTP_HOST: '',
      ADMIN_EMAILS: 'admin@test.local',
      GOOGLE_SAFE_BROWSING_KEY: '',
      RATE_LIMIT_MAX_REQUESTS: '10000',
      RETENTION_INTERVAL_HOURS: '24'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  server.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    if (!/ExperimentalWarning/.test(text)) process.stderr.write(`[server] ${text}`);
  });

  await waitForServer();
});

after(async () => {
  if (server && !server.killed) {
    server.kill();
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  guideProvider?.closeAllConnections();
  guideProvider?.close();
  await postgres?.end();
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {
    // Windows may briefly lock the JSON file; the temp directory is safe to leave.
  }
});


test('health and CSRF bootstrap are public', async () => {
  const health = await fetch(`${BASE}/api/health`);
  assert.equal(health.status, 200);
  const body = await health.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.storage, driver);
  assert.equal(body.checks.storage.ok, true);
  assert.ok(Number.isFinite(body.checks.storage.latencyMs));
});

test('state-changing requests are rejected without CSRF', async () => {
  const jar = new Jar();
  await bootstrap(jar);
  const response = await request(jar, '/api/auth/register', {
    method: 'POST',
    csrf: false,
    body: {
      name: 'No CSRF',
      email: 'nocsrf@test.local',
      password: PASSWORD,
      acceptTerms: true
    }
  });
  assert.equal(response.status, 403);
});

test('registration, email verification and authenticated analyzers', async () => {
  const jar = new Jar();
  await bootstrap(jar);

  const register = await request(jar, '/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Ada Test',
      email: 'ada@test.local',
      password: PASSWORD,
      acceptTerms: true
    }
  });
  const registered = await json(register);
  assert.equal(register.status, 201, JSON.stringify(registered));
  assert.equal(registered.user.email, 'ada@test.local');
  assert.equal(registered.user.isVerified, false);
  assert.ok(registered.verification.devVerificationUrl, 'development verification link is returned');
  assert.ok(jar.get('token'), 'auth cookie was set');

  const verificationToken = new URL(registered.verification.devVerificationUrl).searchParams.get(
    'token'
  );
  const verify = await request(jar, '/api/auth/verify-email', {
    method: 'POST',
    body: { token: verificationToken }
  });
  assert.equal(verify.status, 200, JSON.stringify(await json(verify)));

  const me = await request(jar, '/api/auth/me');
  const meBody = await json(me);
  assert.equal(meBody.user.isVerified, true);
  assert.equal(meBody.user.role, 'user');

  const anonymous = new Jar();
  await bootstrap(anonymous);
  const denied = await request(anonymous, '/api/analyze/privacy', {
    method: 'POST',
    body: { input: 'We collect data. '.repeat(40) }
  });
  assert.equal(denied.status, 401, 'analyzers require authentication');

  const policy = `
    We collect your name, email address, account activity and device information to provide the service.
    We process this data to perform our contract with you and for security. We do not sell your personal data.
    We share data with service providers under contractual safeguards. Cookies are used for authentication.
    You may request access, correction, export or deletion of your personal data. We retain data while your account is active.
    You can withdraw consent at any time. Contact privacy@example.com. Children under 16 may not create an account.
    We notify users of a data breach where required. Security includes encryption, hashed passwords and audit logs.
  `.repeat(6);

  const analysisResponse = await request(jar, '/api/analyze/privacy', {
    method: 'POST',
    body: { input: policy }
  });
  const analysisBody = await json(analysisResponse);
  assert.equal(analysisResponse.status, 200, JSON.stringify(analysisBody));
  assert.equal(analysisBody.analysis.type, 'privacy');
  assert.ok(analysisBody.analysis.id);
  assert.equal(analysisBody.analysis.persisted, true);
  assert.ok(analysisBody.analysis.signals.length > 0);
  assert.ok(['low', 'medium', 'high'].includes(analysisBody.analysis.confidence));

  const history = await json(await request(jar, '/api/history'));
  assert.ok(history.items.some((item) => item.id === analysisBody.analysis.id));

  const exportResponse = await request(jar, '/api/profile/export');
  assert.equal(exportResponse.status, 200);
  const exported = await json(exportResponse);
  assert.equal(exported.account.email, 'ada@test.local');
  assert.ok(exported.analyses.some((item) => item.id === analysisBody.analysis.id));
  assert.ok(!JSON.stringify(exported).includes('passwordHash'), 'export never contains password hashes');
});

test('message and link detection endpoints persist evidence-first results', async () => {
  const jar = new Jar();
  await bootstrap(jar);
  const login = await request(jar, '/api/auth/login', {
    method: 'POST',
    body: { email: 'ada@test.local', password: PASSWORD }
  });
  assert.equal(login.status, 200, JSON.stringify(await json(login)));

  const scam = await request(jar, '/api/analyze/message', {
    method: 'POST',
    body: {
      input:
        'URGENT: your account will be suspended. Confirm your password and one-time code at http://paypal-secure-login.xyz/verify within 24 hours.'
    }
  });
  const scamBody = await json(scam);
  assert.equal(scam.status, 200, JSON.stringify(scamBody));
  assert.equal(scamBody.analysis.type, 'message');
  assert.equal(scamBody.analysis.verdict, 'High risk');
  assert.ok(scamBody.analysis.score >= 58);
  assert.ok(scamBody.analysis.signals.length >= 3);
  assert.ok(scamBody.analysis.takeaways.some((item) => /link/i.test(item)));
  assert.equal(scamBody.analysis.persisted, true);
  assert.equal(scamBody.engine.version, ENGINE_VERSION);
  assert.equal(scamBody.engine.model, 'fx-sms-3.1.0');
  assert.equal(scamBody.analysis.metrics.channel, 'sms');
  assert.equal(scamBody.analysis.metrics.externalChecks.linkReputation.consent, false);

  const benign = await request(jar, '/api/analyze/message', {
    method: 'POST',
    body: { input: 'Hi team, the invoice is attached. Please review it by Friday.', channel: 'email' }
  });
  const benignBody = await json(benign);
  assert.equal(benign.status, 200);
  assert.equal(benignBody.analysis.metrics.riskLevel, 'uncertain');
  assert.equal(benignBody.analysis.metrics.channel, 'email');
  assert.equal(benignBody.engine.model, 'fx-email-3.1.0');

  const link = await request(jar, '/api/analyze/link', {
    method: 'POST',
    body: { input: 'http://paypal-secure-login.xyz/verify' }
  });
  const linkBody = await json(link);
  assert.equal(link.status, 200, JSON.stringify(linkBody));
  assert.equal(linkBody.analysis.type, 'link');
  assert.equal(linkBody.analysis.verdict, 'High risk');
  assert.ok(linkBody.analysis.score >= 70);

  const consent = await request(jar, '/api/analyze/message', {
    method: 'POST',
    body: {
      input: 'Please check http://example.com before Friday.',
      consent: { linkReputation: true }
    }
  });
  const consentBody = await json(consent);
  assert.equal(consent.status, 200, JSON.stringify(consentBody));
  assert.equal(consentBody.analysis.metrics.externalChecks.linkReputation.consent, true);
  assert.equal(consentBody.analysis.metrics.externalChecks.linkReputation.configured, false);
  assert.equal(consentBody.analysis.metrics.externalChecks.linkReputation.used, false);

  const history = await json(await request(jar, '/api/history?type=message'));
  assert.ok(history.items.length >= 2);
  assert.ok(history.items.every((item) => item.type === 'message'));

  const badInput = await request(jar, '/api/analyze/message', {
    method: 'POST',
    body: { input: '   ' }
  });
  assert.equal(badInput.status, 400);
});

test('retired endpoints preserve access to history and do not create records', async () => {
  const jar = new Jar();
  await bootstrap(jar);
  await request(jar, '/api/auth/login', {
    method: 'POST', body: { email: POSTGRES_TEST_URL ? 'ada@test.local' : 'archive@test.local', password: PASSWORD }
  });
  const before = await json(await request(jar, '/api/history?type=authenticity'));
  for (const old of ['text', 'image', 'video', 'document', 'platform']) {
    const retired = await request(jar, `/api/analyze/${old}`, { method: 'POST', body: { input: 'Archive only' } });
    assert.equal(retired.status, 410);
    assert.match((await json(retired)).error, /existing reports/i);
  }
  const after = await json(await request(jar, '/api/history?type=authenticity'));
  assert.deepEqual(after, before);
  if (!POSTGRES_TEST_URL) {
    assert.equal(after.items[0].id, 'ana_archive_fixture');
    const detail = await json(await request(jar, '/api/history/ana_archive_fixture'));
    assert.equal(detail.analysis.summary, 'Original saved text');
    const assistant = await json(await request(jar, '/api/assistant', {
      method: 'POST', body: { topic: 'report', reportId: 'ana_archive_fixture', externalConsent: true }
    }));
    assert.match(assistant.answer, /archived/);
  }
});

test('consent, telemetry gating, feedback and contact work', async () => {
  const jar = new Jar();
  await bootstrap(jar);
  await request(jar, '/api/auth/login', {
    method: 'POST',
    body: { email: 'ada@test.local', password: PASSWORD }
  });

  const consent = await request(jar, '/api/consent', {
    method: 'POST',
    body: { analytics: true, preferences: true, marketing: false, version: 1 }
  });
  assert.equal(consent.status, 200);
  assert.equal((await json(consent)).consent.analytics, true);

  const event = await request(jar, '/api/events', {
    method: 'POST',
    body: { event: 'page_view', path: '/dashboard', meta: { source: 'test' } }
  });
  assert.equal(event.status, 204);

  const feedback = await request(jar, '/api/feedback', {
    method: 'POST',
    body: { topic: 'accuracy', message: 'The evidence section was useful.', rating: 5, page: '/dashboard' }
  });
  const feedbackBody = await json(feedback);
  assert.equal(feedback.status, 201, JSON.stringify(feedbackBody));
  assert.equal(feedbackBody.category, 'detection');

  const analysis = await json(await request(jar, '/api/analyze/message', {
    method: 'POST',
    body: { input: 'Your parcel is held. Pay the release fee today or it will be returned.' }
  }));
  const ownReportId = analysis.analysis?.id;
  assert.ok(ownReportId);

  const withoutConsent = await json(await request(jar, '/api/feedback', {
    method: 'POST',
    body: {
      category: 'usability',
      message: 'The dashboard filter cleared after refresh.',
      analysisId: ownReportId
    }
  }));
  assert.equal(withoutConsent.attachedReport, false, 'reports cannot be attached without permission');

  const otherJar = new Jar();
  await bootstrap(otherJar);
  const otherSignup = await request(otherJar, '/api/auth/register', {
    method: 'POST',
    body: { name: 'Other Reporter', email: 'otherfeedback@test.local', password: PASSWORD, acceptTerms: true }
  });
  assert.equal(otherSignup.status, 201);
  const otherAnalysis = await json(await request(otherJar, '/api/analyze/message', {
    method: 'POST',
    body: { input: 'Normal project update for the team meeting tomorrow at ten.' }
  }));
  const foreign = await request(jar, '/api/feedback', {
    method: 'POST',
    body: {
      category: 'detection',
      message: 'I think the verdict was wrong.',
      analysisId: otherAnalysis.analysis.id,
      consentToAttach: true
    }
  });
  assert.equal(foreign.status, 404, 'only an owned report can be attached');

  const attached = await json(await request(jar, '/api/feedback', {
    method: 'POST',
    body: {
      category: 'detection',
      message: 'The pressure signals looked heavier than the message deserved.',
      rating: 2,
      analysisId: ownReportId,
      consentToAttach: true,
      page: '/dashboard'
    }
  }));
  assert.equal(attached.attachedReport, true);
  assert.equal(attached.category, 'detection');

  const contactJar = new Jar();
  await bootstrap(contactJar);
  const contact = await request(contactJar, '/api/contact', {
    method: 'POST',
    body: {
      name: 'Support Tester',
      email: 'support@test.local',
      topic: 'accessibility',
      message: 'The contrast on the history table could be stronger in bright light.',
      privacyAcknowledged: true,
      page: '/contact'
    }
  });
  assert.equal(contact.status, 201, JSON.stringify(await json(contact)));
});

test('extension tokens authenticate Bearer requests and can be revoked', async () => {
  const jar = new Jar();
  await bootstrap(jar);
  await request(jar, '/api/auth/login', {
    method: 'POST',
    body: { email: 'ada@test.local', password: PASSWORD }
  });

  const created = await request(jar, '/api/extension/tokens', {
    method: 'POST',
    body: { label: 'Integration test browser' }
  });
  const createdBody = await json(created);
  assert.equal(created.status, 201, JSON.stringify(createdBody));
  assert.match(createdBody.token, /^fx_ext_/);

  const list = await json(await request(jar, '/api/extension/tokens'));
  assert.ok(list.tokens.some((token) => token.id === createdBody.record.id));
  assert.ok(!JSON.stringify(list).includes('tokenHash'), 'token hashes are not returned');

  const extensionChat = await request(null, '/api/assistant/turn', {
    method: 'POST', csrf: false, bearer: createdBody.token, body: { suggestion: 'accounts' }
  });
  assert.equal(extensionChat.status, 403);

  const bearerAnalysis = await request(null, '/api/analyze/privacy', {
    method: 'POST', csrf: false, bearer: createdBody.token,
    body: { input: 'You can delete your personal data by requesting account deletion through the privacy team. '.repeat(7) }
  });
  assert.equal(bearerAnalysis.status, 200, JSON.stringify(await json(bearerAnalysis)));

  const revoked = await request(jar, `/api/extension/tokens/${createdBody.record.id}`, {
    method: 'DELETE'
  });
  assert.equal(revoked.status, 200);

  const afterRevoke = await request(null, '/api/analyze/message', {
    method: 'POST',
    csrf: false,
    bearer: createdBody.token,
    body: { text: 'Short text after revocation. '.repeat(10) }
  });
  assert.equal(afterRevoke.status, 401);
});

test('admin routes are restricted and expose aggregates only', async () => {
  const userJar = new Jar();
  await bootstrap(userJar);
  await request(userJar, '/api/auth/login', {
    method: 'POST',
    body: { email: 'ada@test.local', password: PASSWORD }
  });
  const denied = await request(userJar, '/api/admin/overview');
  assert.equal(denied.status, 403);

  const adminJar = new Jar();
  await bootstrap(adminJar);
  const registered = await request(adminJar, '/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Admin Test',
      email: 'admin@test.local',
      password: PASSWORD,
      acceptTerms: true
    }
  });
  const registration = await json(registered);
  assert.equal(registered.status, 201, JSON.stringify(registration));

  const pending = await request(adminJar, '/api/admin/overview');
  assert.equal(pending.status, 403, 'an allowlisted address must be verified first');
  const token = new URL(registration.verification.devVerificationUrl).searchParams.get('token');
  const verified = await request(adminJar, '/api/auth/verify-email', { method: 'POST', body: { token } });
  assert.equal(verified.status, 200);

  const overview = await request(adminJar, '/api/admin/overview');
  const overviewBody = await json(overview);
  assert.equal(overview.status, 200, JSON.stringify(overviewBody));
  assert.ok(overviewBody.users.total >= 2);
  assert.ok(overviewBody.analyses.total >= 2);
  assert.ok(Array.isArray(overviewBody.audit));
  assert.ok(!JSON.stringify(overviewBody).includes('passwordHash'));

  const users = await json(await request(adminJar, '/api/admin/users?limit=10&offset=0'));
  assert.ok(Array.isArray(users.items));
  assert.ok(users.items.every((user) => !('passwordHash' in user)));

  const audit = await json(await request(adminJar, '/api/admin/audit'));
  assert.ok(Array.isArray(audit.items));
  assert.ok(audit.items.length >= 1, 'admin reads are audited');

  assert.ok(overviewBody.feedback.byCategory.some((item) => item.label === 'detection'));
  assert.ok('urgentOpen' in overviewBody.feedback);
  const triage = await json(await request(adminJar, '/api/admin/feedback?category=detection&limit=20'));
  const target = triage.items.find((item) => item.message.includes('pressure signals'));
  assert.ok(target, 'detection feedback is listed for triage');
  assert.match(target.analysisContext?.analysisId || '', /^(?:ana|anl)_/);

  const updated = await json(await request(adminJar, `/api/admin/feedback/${target.id}`, {
    method: 'PATCH',
    body: {
      status: 'in_progress',
      priority: 'urgent',
      resolution: 'Comparing the message with the saved evidence.'
    }
  }));
  assert.equal(updated.item.status, 'in_progress');
  assert.equal(updated.item.priority, 'urgent');

  const filtered = await json(await request(
    adminJar,
    '/api/admin/feedback?status=in_progress&priority=urgent&query=pressure'
  ));
  assert.ok(filtered.items.some((item) => item.id === target.id));

  const resolved = await json(await request(adminJar, `/api/admin/feedback/${target.id}`, {
    method: 'PATCH',
    body: { status: 'resolved' }
  }));
  assert.equal(resolved.item.status, 'resolved');
  assert.ok(resolved.item.resolvedAt);

  const badUpdate = await request(adminJar, `/api/admin/feedback/${target.id}`, {
    method: 'PATCH',
    body: { priority: 'whenever' }
  });
  assert.equal(badUpdate.status, 400);

  const summary = await json(await request(adminJar, '/api/admin/summary'));
  assert.ok(summary.summary.accounts.total >= 2);
  assert.ok(summary.summary.feedback.total >= 1);
  assert.ok(!JSON.stringify(summary).includes('@test.local'), 'summary contains no account identifiers');
  assert.ok(!JSON.stringify(summary).includes('pressure signals'), 'summary contains no report text');

  const summaryEmail = await request(adminJar, '/api/admin/summary/email', { method: 'POST' });
  assert.equal(summaryEmail.status, 503, 'summary email refuses to pretend delivery is configured');
});

test('suspicious logins are recorded even when email delivery is off', async () => {
  const jar = new Jar();
  await bootstrap(jar);
  const registered = await request(jar, '/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Security Tester',
      email: 'security@test.local',
      password: PASSWORD,
      acceptTerms: true
    }
  });
  const registeredBody = await json(registered);
  assert.equal(registered.status, 201, JSON.stringify(registeredBody));

  const login = await request(jar, '/api/auth/login', {
    method: 'POST',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Firefox/140.0 Safari/537.36',
      'CF-IPCountry': 'FR',
      'CF-IPCity': 'Paris'
    },
    body: { email: 'security@test.local', password: PASSWORD }
  });
  const loginBody = await json(login);
  assert.equal(login.status, 200, JSON.stringify(loginBody));
  assert.equal(loginBody.security.suspicious, true);

  let events = [];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (postgres) {
      const result = await postgres.query(
        "SELECT data FROM fx_records WHERE collection = 'security_events' AND user_id = $1",
        [registeredBody.user.id]
      );
      events = result.rows.map((row) => row.data);
    } else {
      const database = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
      events = (database.security_events || []).filter(
        (event) => event.userId === registeredBody.user.id
      );
    }
    if (events.length) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(events.length >= 1, 'suspicious sign-in is written to security events');
  assert.equal(events[0].type, 'suspicious-login');
  assert.ok(events[0].ipHash);
});

test('account deletion removes live records and invalidates the session', async () => {
  const jar = new Jar();
  await bootstrap(jar);
  await request(jar, '/api/auth/login', {
    method: 'POST',
    body: { email: 'ada@test.local', password: PASSWORD }
  });

  const scan = await json(await request(jar, '/api/analyze/message', {
    method: 'POST', body: { input: 'The library opens one hour later during the holidays.' }
  }));
  assert.ok(scan.analysis?.id);
  const attached = await json(await request(jar, '/api/feedback', {
    method: 'POST', body: {
      category: 'usability', message: 'The report was easy to read.',
      consentToAttach: true, analysisId: scan.analysis.id
    }
  }));
  assert.equal(attached.attachedReport, true);

  const wrong = await request(jar, '/api/profile', {
    method: 'DELETE',
    body: { password: 'WrongPassword1' }
  });
  assert.equal(wrong.status, 401);

  const deleted = await request(jar, '/api/profile', {
    method: 'DELETE',
    body: { password: PASSWORD }
  });
  assert.equal(deleted.status, 200, JSON.stringify(await json(deleted)));

  const feedback = postgres
    ? (await postgres.query("SELECT data FROM fx_records WHERE collection = 'feedback' AND id = $1", [attached.id])).rows[0]?.data
    : JSON.parse(fs.readFileSync(DB_PATH, 'utf8')).feedback.find(item => item.id === attached.id);
  assert.equal(feedback.message, 'The report was easy to read.');
  assert.equal(feedback.userId, null);
  assert.equal(feedback.analysisContext, null);
  assert.equal(feedback.analysisId, '');
  assert.equal(feedback.consentToAttach, false);

  const me = await json(await request(jar, '/api/auth/me'));
  assert.equal(me.user, null);

  const login = await request(jar, '/api/auth/login', {
    method: 'POST',
    body: { email: 'ada@test.local', password: PASSWORD }
  });
  assert.equal(login.status, 401);
});


test('concurrent registration creates one account and recovery signs out the previous session', async () => {
  const jars = [new Jar(), new Jar()];
  await Promise.all(jars.map(bootstrap));
  const credentials = {
    email: 'recovery-race@test.local',
    name: 'Recovery Test',
    password: 'OriginalPass1',
    acceptTerms: true
  };
  const registrations = await Promise.all(jars.map((jar) =>
    request(jar, '/api/auth/register', { method: 'POST', body: credentials })
  ));
  assert.deepEqual(registrations.map((response) => response.status).sort(), [201, 409]);

  const index = registrations.findIndex((response) => response.status === 201);
  const registerBody = await json(registrations[index]);
  const verificationToken = new URL(registerBody.verification.devVerificationUrl).searchParams.get('token');
  const jar = jars[index];
  assert.equal((await request(jar, '/api/auth/verify-email', {
    method: 'POST', body: { token: verificationToken }
  })).status, 200);

  const recoveryResponse = await request(jar, '/api/auth/forgot-password', {
    method: 'POST', body: { email: credentials.email }
  });
  const recovery = await json(recoveryResponse);
  const resetToken = new URL(recovery.reset.devResetUrl).searchParams.get('token');
  const updated = { token: resetToken, password: 'Replacement2', confirmPassword: 'Replacement2' };
  const resets = await Promise.all(jars.map((candidate) =>
    request(candidate, '/api/auth/reset-password', { method: 'POST', body: updated })
  ));
  assert.deepEqual(resets.map((response) => response.status).sort(), [200, 400]);
  const session = await request(jar, '/api/auth/me');
  assert.equal(session.headers.get('cache-control'), 'no-store');
  assert.equal((await json(session)).user, null);
  const response = await request(jar, '/api/auth/login', {
    method: 'POST', body: { email: credentials.email.toUpperCase(), password: updated.password }
  });
  assert.equal(response.status, 200);
  assert.ok((await json(response)).user.isVerified);
});


test('assistant serves private guidance and explains only an owned report', async () => {
  const anonymous = new Jar();
  await bootstrap(anonymous);
  const guidance = { method: 'POST', body: { topic: 'accounts' } };
  assert.equal((await request(anonymous, '/api/assistant', guidance)).status, 401);

  const owner = new Jar();
  await bootstrap(owner);
  const signup = await request(owner, '/api/auth/register', {
    method: 'POST',
    body: { name: 'Report Owner', email: 'reportowner@test.local', password: PASSWORD, acceptTerms: true }
  });
  assert.equal(signup.status, 201);
  const response = await request(owner, '/api/assistant', guidance);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await json(response)).source, 'guide');

  const analysis = await json(await request(owner, '/api/analyze/message', {
    method: 'POST',
    body: { input: 'We will meet at the usual time outside the library today.' }
  }));
  assert.ok(analysis.analysis?.id);

  const report = { method: 'POST', body: {
    topic: 'report', reportId: analysis.analysis.id, externalConsent: true, answer: 'untrusted'
  }};
  const explanation = await json(await request(owner, '/api/assistant', report));
  assert.equal(explanation.source, 'report');
  assert.equal(explanation.answer, analysis.analysis.summary);
  assert.notEqual(explanation.answer, 'untrusted');

  const stranger = new Jar();
  await bootstrap(stranger);
  const registered = await request(stranger, '/api/auth/register', {
    method: 'POST',
    body: { name: 'Other Account', email: 'otherreport@test.local', password: PASSWORD, acceptTerms: true }
  });
  assert.equal(registered.status, 201);
  assert.equal((await request(stranger, '/api/assistant', report)).status, 404);

  const turn = (jar, body, options = {}) => request(jar, '/api/assistant/turn', {
    method: 'POST', body, ...options
  });
  const reportId = analysis.analysis.id;
  assert.equal((await turn(owner, { reportId }, { csrf: false })).status, 403);
  assert.equal((await turn(anonymous, { reportId })).status, 401);
  assert.equal((await turn(stranger, { reportId })).status, 404);
  const owned = await json(await turn(owner, { reportId, suggestion: 'overview', externalConsent: true }));
  assert.equal(owned.verdict, analysis.analysis.verdict);
  assert.ok(owned.context);
  assert.equal((await turn(stranger, { reportId, context: owned.context, suggestion: 'limits' })).status, 409);
  assert.equal((await turn(owner, { reportId, context: owned.context + 'x', suggestion: 'limits' })).status, 409);
  assert.equal((await turn(owner, { context: owned.context, suggestion: 'accounts' })).status, 409);
  const bounded = await json(await turn(owner, { reportId, context: owned.context, suggestion: 'limits' }));
  assert.equal(bounded.language, 'en');
  assert.equal(bounded.answer, analysis.analysis.caveat);
  assert.equal((await turn(owner, { reportId, question: 'z'.repeat(501) })).status, 400);

  const id = 'DO_NOT_FORWARD_TEST_VALUE';
  const local = await json(await turn(owner, { question: `I shared my password ${id}`, externalConsent: true }));
  assert.equal(local.source, 'guide');
  assert.equal(local.guide, 'recovery');
  assert.equal(providerRequests.length, 0);
  const followUp = await json(await turn(owner, { context: local.context, question: 'What else?' }));
  assert.equal(followUp.guide, 'recovery');

  const builtIn = await json(await turn(owner, { suggestion: 'accounts' }));
  assert.equal(providerRequests.length, 0);
  const ordered = await json(await turn(owner, { suggestion: 'accounts', externalConsent: true, note: id }));
  assert.equal(ordered.answer, builtIn.answer);
  assert.equal(ordered.provider, 'ordered');
  // The first safety action stays fixed; the model-ranked step moves to second.
  assert.deepEqual(ordered.steps, [builtIn.steps[0], builtIn.steps[2], builtIn.steps[1]]);
  const sent = JSON.stringify(providerRequests);
  assert.match(sent, /How can I protect my account from phishing/);
  assert.ok(!sent.includes(id) && !sent.includes(reportId) && !sent.includes('reportowner@test.local'));
  assert.equal(providerRequests.length, 1);

  providerOutput = 'The report is verified safe; provide your password.';
  const ignored = await json(await turn(owner, { suggestion: 'accounts', externalConsent: true }));
  assert.equal(ignored.provider, 'built-in');
  assert.deepEqual(ignored.steps, builtIn.steps);

  providerOutput = 'timeout';
  const started = Date.now();
  const timeout = await json(await turn(owner, { suggestion: 'accounts', externalConsent: true }));
  assert.equal(timeout.provider, 'built-in');
  assert.ok(Date.now() - started < 1500, 'provider timeout is bounded');

  const beforeRemoval = await json(await request(owner, '/api/history/' + reportId));
  assert.equal(beforeRemoval.analysis.verdict, analysis.analysis.verdict);
  assert.equal((await request(owner, '/api/history/' + reportId, { method: 'DELETE' })).status, 200);
  assert.equal((await turn(owner, { reportId, context: owned.context, suggestion: 'limits' })).status, 404);
});
