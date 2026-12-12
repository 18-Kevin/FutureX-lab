import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import { getPublicOrigin } from '../config/origin.mjs';

const backend = path.resolve(import.meta.dirname, '..');

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject).listen(0, '127.0.0.1',
      () => resolve(server.address().port));
  });
}

test('public origin is normalized and requires plain HTTPS authority in production', () => {
  const production = { NODE_ENV: 'production' };
  assert.equal(getPublicOrigin({ ...production, RENDER_EXTERNAL_URL: 'https://futurex.example/' }),
    'https://futurex.example');
  assert.equal(getPublicOrigin({ ...production, FRONTEND_URL: ' https://lab.example:443/ ' }),
    'https://lab.example');
  for (const FRONTEND_URL of ['', 'http://lab.example', 'https://lab.example/app', 'https://lab.example/?a=b',
    'https://lab.example/#token', 'https:lab.example', 'https://a:b@lab.example', 'file:///etc/passwd']) {
    assert.throws(() => getPublicOrigin({ ...production, FRONTEND_URL }));
  }
});

test('production refuses to initialize an empty JSON database', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-missing-storage-'));
  const database = path.join(dir, 'missing.json');
  try {
    const result = spawnSync(process.execPath, ['server.mjs'], {
      cwd: backend, encoding: 'utf8', timeout: 8000,
      env: { ...process.env, NODE_ENV: 'production', FRONTEND_URL: 'https://lab.example',
        DB_DRIVER: 'json', DATABASE_PATH: database, JWT_SECRET: randomBytes(40).toString('hex') }
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /JSON production storage requires an existing database/);
    assert.equal(fs.existsSync(database), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('production auth over HTTPS keeps sessions and delivers single-use links on one origin', { timeout: 45000 }, async (t) => {
  try {
    execFileSync('openssl', ['version'], { stdio: 'ignore' });
  } catch {
    return t.skip('OpenSSL is needed for the local HTTPS fixture.');
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-production-auth-'));
  let server;
  async function stop() {
    if (!server || server.exitCode !== null || server.signalCode !== null) return;
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  }
  t.after(async () => {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', path.join(dir, 'key.pem'),
    '-out', path.join(dir, 'cert.pem')], { stdio: 'ignore' });

  let holdEmail;
  let acceptEmail = true;
  const messages = [];

  const mailer = http.createServer(async (req, res) => {
    if (req.headers['api-key'] !== 'fixture-key') return res.writeHead(403).end();
    if (req.url === '/v3/senders' && req.method === 'GET') {
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        senders: [{ email: 'mail@futurex.test', active: true }]
      }));
    }
    if (req.url !== '/v3/smtp/email' || req.method !== 'POST') return res.writeHead(404).end();
    let text = '';
    for await (const chunk of req) text += chunk;
    const message = JSON.parse(text);
    messages.push(message);
    if (holdEmail && message.textContent?.includes('/reset-password?')) await holdEmail;
    res.writeHead(acceptEmail ? 201 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ messageId: 'fixture-receipt' }));
  });
  const mailPort = await listen(mailer);
  t.after(() => mailer.closeAllConnections());
  t.after(() => mailer.close());

  // Replace only the transactional provider in this child process.
  const preload = path.join(dir, 'mail-fixture.mjs');
  fs.writeFileSync(preload, `
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url, options) => originalFetch(
      String(url).replace(/^https:\\/\\/api\\.brevo\\.com(?=\\/)/, 'http://127.0.0.1:${mailPort}'),
      options
    );
  `);

  const reserving = http.createServer();
  const port = await listen(reserving);
  await new Promise(resolve => reserving.close(resolve));
  const edge = https.createServer({
    key: fs.readFileSync(path.join(dir, 'key.pem')),
    cert: fs.readFileSync(path.join(dir, 'cert.pem'))
  }, (req, res) => {
    const upstream = http.request({
      host: '127.0.0.1', port, path: req.url, method: req.method,
      headers: { ...req.headers, 'x-forwarded-proto': 'https', 'x-forwarded-for': '127.0.0.1' }
    }, reply => { res.writeHead(reply.statusCode, reply.headers); reply.pipe(res); });
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  });
  const edgePort = await listen(edge);
  t.after(() => edge.closeAllConnections());
  t.after(() => edge.close());
  const origin = `https://127.0.0.1:${edgePort}`;
  const password = 'OldExamplePass1';
  const legacyToken = randomBytes(32).toString('base64url');
  const database = path.join(dir, 'database.json');
  fs.writeFileSync(database, JSON.stringify({
    users: [{ _id: 'legacy-user', email: 'legacy@futurex.test', name: 'Legacy Account',
      passwordHash: await bcrypt.hash(password, 4) }],
    analyses: [],
    email_verifications: [{ userId: 'legacy-user', token: legacyToken,
      expiresAt: new Date(Date.now() + 3600000).toISOString() }]
  }), { mode: 0o600 });
  const env = { ...process.env, PORT: String(port), NODE_ENV: 'production', FRONTEND_URL: origin,
    DB_DRIVER: 'json', DATABASE_PATH: database, JWT_SECRET: randomBytes(40).toString('hex'),
    EMAIL_TRANSPORT: 'brevo', BREVO_API_KEY: 'fixture-key', EMAIL_FROM: 'FutureX Lab <mail@futurex.test>',
    AI_PROVIDER: 'off' };
  function request(cookies, route, body, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = https.request({
        hostname: '127.0.0.1', port: edgePort, rejectUnauthorized: false,
        path: route, method: body === undefined ? 'GET' : 'POST',
        headers: {
          cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; '),
          ...(body === undefined ? {} : { origin, 'content-type': 'application/json',
            'x-csrf-token': cookies.get('fx_csrf') || '' }),
          ...headers
        }
      }, res => {
        let text = '';
        for (const raw of res.headers['set-cookie'] || []) {
          const pair = raw.split(';')[0];
          const colon = pair.indexOf('=');
          cookies.set(pair.slice(0, colon), pair.slice(colon + 1));
        }
        res.setEncoding('utf8');
        res.on('data', value => { text += value; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text,
          data: res.headers['content-type']?.includes('application/json') ? JSON.parse(text) : null }));
      });
      req.on('error', reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  async function start() {
    server = spawn(process.execPath, ['--import', preload, 'server.mjs'],
      { cwd: backend, env, stdio: 'ignore' });
    for (let tries = 0; tries < 50; tries++) {
      const result = await request(new Map(), '/api/health');
      if (result.status === 200) return result;
      await pause(100);
    }
    assert.fail('Production fixture did not start.');
  }
  const preflight = spawn(process.execPath, ['--import', preload, 'scripts/verify-email-transport.mjs'],
    { cwd: backend, env, stdio: 'ignore' });
  assert.equal((await once(preflight, 'exit'))[0], 0);
  assert.equal(messages.length, 0, 'preflight authenticates without sending an email');

  const health = await start();
  assert.equal(health.data.publicOrigin, origin);
  assert.equal(health.headers['set-cookie'], undefined);

  const blank = new Map();
  const alias = await request(blank, '/verify-email?token=sample%2Bvalue', undefined, { host: 'legacy.example.test' });
  assert.equal(alias.status, 302);
  assert.equal(alias.headers.location, origin + '/verify-email?token=sample%2Bvalue');
  assert.equal(alias.headers['set-cookie'], undefined);
  const blocked = await request(blank, '/api/auth/login', {}, { host: 'legacy.example.test' });
  assert.equal(blocked.status, 421);
  assert.equal(blocked.headers.location, undefined);

  await request(blank, '/api/csrf');
  const email = 'new-account@futurex.test';
  const registration = { email, password, name: 'Example Account', acceptTerms: true };
  assert.equal((await request(blank, '/api/auth/register', registration, { origin: 'https://other.example' })).status, 403);
  const registered = await request(blank, '/api/auth/register', registration);
  assert.equal(registered.status, 201);
  assert.equal(registered.data.user.isVerified, false);
  assert.equal(registered.data.verification.emailSent, true);
  assert.equal(registered.data.verification.devVerificationUrl, undefined);
  assert.ok(registered.headers['set-cookie'].some(cookie =>
    /^token=/.test(cookie) && /; HttpOnly/.test(cookie) && /; Secure/.test(cookie) && /; SameSite=Lax/.test(cookie)));

  function linkFromMessage(message, endpoint) {
    const link = new URL(message.textContent.match(/https:\/\/\S+/)[0]);
    assert.equal(link.origin, origin);
    assert.equal(link.pathname, endpoint);
    return link;
  }
  const verification = linkFromMessage(messages[0], '/verify-email');
  const page = await request(blank, verification.pathname + verification.search);
  assert.equal(page.status, 200);
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.match(page.text, /id="verifySubmit"/);
  assert.equal((await request(blank, '/api/auth/me')).data.user.isVerified, false);
  assert.equal((await request(blank, '/api/auth/verify-email', { token: verification.searchParams.get('token') })).status, 200);

  await stop();
  await start();
  assert.equal((await request(blank, '/api/auth/me')).data.user.isVerified, true);
  assert.equal((await request(blank, '/dashboard')).status, 200);

  // A failed replacement mail cannot invalidate an earlier delivered link.
  const legacy = new Map();
  await request(legacy, '/api/csrf');
  assert.equal((await request(legacy, '/api/auth/login', { email: 'legacy@futurex.test', password })).status, 200);
  acceptEmail = false;
  assert.equal((await request(legacy, '/api/auth/resend-verification', {})).status, 503);
  assert.equal((await request(legacy, '/api/auth/verify-email', { token: legacyToken })).status, 200);
  acceptEmail = true;

  // Concurrent requests get the same public response and send one recovery email.
  let releaseMail;
  holdEmail = new Promise(resolve => { releaseMail = resolve; });
  t.after(releaseMail);
  const recoveryMessages = () => messages.filter(message => message.textContent?.includes('/reset-password?'));
  const beforeRecovery = recoveryMessages().length;
  const firstRequest = request(blank, '/api/auth/forgot-password', { email });
  try {
    for (let tries = 0; tries < 50 && recoveryMessages().length === beforeRecovery; tries++) await pause(50);
    assert.equal(recoveryMessages().length, beforeRecovery + 1);
    const second = await request(blank, '/api/auth/forgot-password', { email });
    assert.equal(second.status, 200);
    assert.equal(recoveryMessages().length, beforeRecovery + 1);
    releaseMail();
    assert.deepEqual((await firstRequest).data, second.data);
  } finally {
    releaseMail();
    holdEmail = null;
  }
  const recovery = linkFromMessage(recoveryMessages().at(-1), '/reset-password');
  const token = recovery.searchParams.get('token');
  const newPassword = 'NewExamplePass2';
  const recoveryBody = { token, password: newPassword, confirmPassword: newPassword };
  assert.equal((await request(blank, '/api/auth/reset-password', recoveryBody)).status, 200);
  assert.equal((await request(blank, '/api/auth/me')).data.user, null);
  assert.equal((await request(blank, '/api/auth/reset-password', recoveryBody)).status, 400);
  assert.equal((await request(blank, '/api/auth/login', { email, password: newPassword })).status, 200);
});
