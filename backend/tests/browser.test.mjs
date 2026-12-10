import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BACKEND = path.resolve(import.meta.dirname, '..');
const PORT = 4900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-browser-'));
const DB_PATH = path.join(TMP, 'database.json');

function findBrowser() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

const executablePath = findBrowser();
let server = null;
let browser = null;
let context = null;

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
  if (!executablePath) return;

  server = spawn(process.execPath, ['server.mjs'], {
    cwd: BACKEND,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(PORT),
      FRONTEND_URL: BASE,
      JWT_SECRET: 'futurex-browser-test-secret-do-not-use-in-production',
      DATABASE_PATH: DB_PATH,
      DB_DRIVER: 'json',
      AI_PROVIDER: 'off',
      EMAIL_SERVICE: '',
      EMAIL_USER: '',
      EMAIL_PASSWORD: '',
      EMAIL_FROM: '',
      SMTP_HOST: '',
      ADMIN_EMAILS: 'browser-admin@test.local',
      RATE_LIMIT_MAX_REQUESTS: '10000'
    },
    stdio: ['ignore', 'ignore', 'pipe']
  });

  server.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    if (!/ExperimentalWarning/.test(text)) process.stderr.write(`[browser-server] ${text}`);
  });

  await waitForServer();
  browser = await chromium.launch({ executablePath, headless: true });
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
});

after(async () => {
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (server && !server.killed) {
    server.kill();
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {
    // Windows may briefly lock the JSON file.
  }
});

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const text = message.text();
      if (!/favicon|fonts\.googleapis|net::ERR_/i.test(text)) errors.push(text);
    }
  });
  return errors;
}

test(
  'browser: consent, registration and dashboard flow',
  { skip: !executablePath ? 'Chrome, Edge or Chromium is not installed.' : false },
  async () => {
    const page = await context.newPage();
    const errors = collectErrors(page);

    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.consent-banner', { timeout: 5000 });
    assert.ok(await page.locator('.consent-banner').isVisible(), 'consent banner is visible');

    await page.click('[data-consent="essential"]');
    await page.waitForSelector('.consent-banner', { state: 'detached' });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('fx_consent_v1')));
    assert.equal(stored.analytics, false);
    assert.equal(stored.essential, true);
    assert.equal(await page.evaluate(() => window.fxConsent().analytics), false);

    await page.click('#authButton');
    await page.waitForSelector('#authModal.open');
    await page.click('#authSwitch');
    await page.waitForSelector('#nameField:not([hidden])');

    await page.fill('#authName', 'Browser Tester');
    await page.fill('#authEmail', 'browser@test.local');
    await page.fill('#authPassword', 'BrowserPass1');
    await page.check('#authTerms');
    await page.click('#authSubmit');

    await page.waitForSelector('#authUser:not([hidden])', { timeout: 8000 });
    assert.equal((await page.textContent('#authUserName')).trim(), 'Browser Tester');
    assert.equal(await page.locator('#authModal').evaluate((node) => node.classList.contains('open')), false);

    await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dashApp:not([hidden])', { timeout: 8000 });
    assert.equal((await page.textContent('#navName')).trim(), 'Browser Tester');
    assert.equal((await page.textContent('#navEmail')).trim(), 'browser@test.local');
    assert.ok(Number(await page.textContent('#statTotal')) >= 0);
    assert.ok(await page.locator('#historyList').isVisible());

    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#scanner', { timeout: 8000 });
    await page.click('#loadScamDemo');
    await page.click('#scanMessageButton');
    await page.waitForSelector('#scanResults:not([hidden])', { timeout: 8000 });
    assert.equal((await page.textContent('#scanBadge')).trim(), 'High risk');
    assert.ok(Number(await page.textContent('#scanScore')) >= 58);
    assert.ok((await page.locator('#scanEvidence .signal-card').count()) >= 3);
    assert.ok((await page.locator('#scanActions li').count()) >= 1);

    await page.click('[data-scan-tab="link-panel"]');
    await page.click('#loadPhishingDemo');
    await page.click('#scanLinkButton');
    await page.waitForSelector('#scanResults:not([hidden])', { timeout: 8000 });
    assert.equal((await page.textContent('#scanBadge')).trim(), 'High risk');

    const styleSample =
      'In today’s fast-paced world, it is important to note that leveraging a robust framework can unlock ' +
      'unprecedented opportunities. Moreover, this comprehensive approach fosters seamless collaboration ' +
      'and empowers teams to navigate complex challenges. Furthermore, meticulous implementation of ' +
      'scalable solutions ensures a holistic outcome across every function of the organisation.';
    await page.fill('#detectText', styleSample);
    await page.click('#checkTextButton');
    await page.waitForFunction(() => document.querySelector('#detectScore')?.textContent !== '—', {
      timeout: 8000
    });
    assert.ok((await page.textContent('#detectConfidence')).includes('descriptive'));
    assert.ok((await page.textContent('#detectCaveat')).includes('cannot prove'));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    assert.ok(overflow <= 2, `mobile layout does not overflow horizontally (${overflow}px)`);

    assert.deepEqual(errors, [], `no uncaught browser errors: ${errors.join(' | ')}`);
    await page.close();
  }
);

test(
  'browser: public legal pages render without errors',
  { skip: !executablePath ? 'Chrome, Edge or Chromium is not installed.' : false },
  async () => {
    const page = await context.newPage();
    const errors = collectErrors(page);
    for (const route of ['/privacy', '/terms', '/cookies', '/ai-disclaimer', '/about', '/licenses', '/contact', '/extension']) {
      const response = await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200, `${route} responds`);
      assert.ok(await page.locator('h1').first().isVisible(), `${route} has a visible heading`);
      assert.ok((await page.title()).includes('FutureX Lab'), `${route} has a branded title`);
    }
    assert.deepEqual(errors, [], `no uncaught browser errors: ${errors.join(' | ')}`);
    await page.close();
  }
);
