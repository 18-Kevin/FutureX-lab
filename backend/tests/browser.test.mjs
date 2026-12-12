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
    const analyticsRequests = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/events') analyticsRequests.push(request.url());
    });

    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.consent-banner', { timeout: 5000 });
    assert.ok(await page.locator('.consent-banner').isVisible(), 'consent banner is visible');

    await page.click('[data-consent="custom"]');
    await page.waitForSelector('.consent-modal.open');
    assert.equal(await page.getByRole('checkbox', { name: 'Optional analytics' }).isChecked(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'consentSettingsTitle');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.consent-banner');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.consent), 'custom');
    assert.equal(analyticsRequests.length, 0);
    await page.click('[data-consent="essential"]');
    await page.waitForSelector('.consent-banner', { state: 'detached' });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('fx_consent_v1')));
    assert.equal(stored.analytics, false);
    assert.equal(stored.essential, true);
    assert.equal(await page.evaluate(() => window.fxConsent().analytics), false);

    const sections = await page.locator('main > section').all();
    assert.equal(sections.length, 6);
    for (const section of sections.slice(0, 5)) {
      assert.equal(await section.locator('form, textarea, input[type="file"]').count(), 0);
    }

    await page.getByRole('button', { name: 'Link', exact: true }).click();
    assert.equal(await page.locator('[data-case="link"]').getAttribute('aria-pressed'), 'true');
    assert.ok(await page.locator('#case-link').isVisible());
    assert.ok(!(await page.locator('#case-message').isVisible()));

    const toolsMenu = page.locator('.product-tools summary');
    await toolsMenu.focus();
    await page.keyboard.press('Enter');
    await page.locator('.product-menu a[href="/tools/message"]').focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.product-tools').getAttribute('open'), null);
    assert.ok(await toolsMenu.evaluate((element) => element === document.activeElement));
    await toolsMenu.click();
    await page.locator('.product-menu a[href="/tools/message"]').click();
    assert.equal(new URL(page.url()).pathname, '/sign-in');
    assert.equal(new URL(page.url()).searchParams.get('next'), '/tools/message');
    await page.locator('[data-auth-alternate]').click();
    await page.fill('#account-name', 'Browser Tester');
    await page.fill('#account-email', 'browser@test.local');
    await page.fill('#account-password', 'BrowserPass1');
    await page.click('#password-toggle');
    assert.equal(await page.locator('#account-password').getAttribute('type'), 'text');
    await page.click('#password-toggle');
    await page.check('[name="acceptTerms"]');
    await page.click('#account-submit');
    await page.waitForSelector('#account-confirmation:not([hidden])');
    const verification = await page.locator('#account-verify').getAttribute('href');
    await page.click('#account-continue');
    assert.equal(new URL(page.url()).pathname, '/tools/message');

    await page.goto(BASE + verification, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#verifySubmit');
    const verified = () => page.evaluate(async () => (await (await fetch('/api/auth/me')).json()).user.isVerified);
    assert.equal(await verified(), false, 'viewing an email link does not consume it');
    await page.click('#verifySubmit');
    await page.getByRole('heading', { name: 'Email verified' }).waitFor();
    assert.equal(await verified(), true);
    assert.equal(new URL(page.url()).search, '', 'the spent token is removed from the address bar');

    await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
    await page.goto(BASE + '/tools/message');
    await page.fill('#account-email', 'browser@test.local');
    await page.fill('#account-password', 'BrowserPass1');
    await page.click('#account-submit');
    await page.waitForURL('**/tools/message');

    await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#dashApp:not([hidden])', { timeout: 8000 });
    assert.equal((await page.textContent('#navName')).trim(), 'Browser Tester');
    assert.equal((await page.textContent('#navEmail')).trim(), 'browser@test.local');
    assert.ok(Number(await page.textContent('#statTotal')) >= 0);
    assert.ok(await page.locator('#historyList').isVisible());
    assert.ok(await page.locator('#onboardingPanel').isVisible(), 'new accounts see the onboarding checklist');
    assert.ok((await page.locator('#notificationList li').count()) >= 1, 'account activity appears as notifications');
    assert.equal(await page.locator('#historyExport').getAttribute('href'), '/api/history/export.csv');

    await page.selectOption('#feedbackCategory', 'usability');
    await page.fill('#feedbackMessage', 'The dashboard feedback form needs a clearer example note.');
    await page.getByRole('button', { name: 'Send feedback', exact: true }).click();
    await page.waitForFunction(() =>
      document.querySelector('#feedbackStatus')?.textContent.includes('received')
    );

    await page.goto(BASE + '/tools/message', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#scanner', { timeout: 8000 });
    await page.click('#loadScamDemo');
    await page.click('#scanMessageButton');
    await page.waitForSelector('#scanResults:not([hidden])', { timeout: 8000 });
    assert.equal((await page.textContent('#scanBadge')).trim(), 'High risk');
    assert.ok(Number(await page.textContent('#scanScore')) >= 58);
    assert.equal(await page.locator('.score-detail').getAttribute('open'), null);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'scanResults');
    await page.locator('.score-detail summary').click();
    assert.ok(await page.locator('#scanScore').isVisible());
    assert.ok((await page.locator('#scanEvidence .signal-card').count()) >= 3);
    assert.ok((await page.locator('#scanActions li').count()) >= 1);

    await page.locator('.xlab-assistant summary').click();
    await page.getByRole('button', { name: 'Explain this report' }).click();
    await page.waitForSelector('.assistant-answer strong');
    assert.ok((await page.locator('.assistant-answer').textContent()).includes('risk'));
    await page.locator('.assistant-topics').getByRole('button', { name: 'Explain evidence 1' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.assistant-answer').length === 2);
    assert.equal(await page.locator('.assistant-answer').last().locator('.assistant-citation').count(), 1);
    await page.selectOption('#assistant-language', 'hi');
    await page.fill('#assistant-question', 'इस जाँच की सीमाएँ क्या हैं?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.assistant-answer').length === 3);
    assert.equal(await page.locator('.assistant-answer').last().getAttribute('lang'), 'hi');
    assert.match(await page.locator('.assistant-answer').last().textContent(), /जाँच की सीमाएँ/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.xlab-assistant').getAttribute('open'), null);

    await page.goto(BASE + '/tools/message');
    await page.fill('#messageInput', 'Hi hello okay!');
    await page.click('#scanMessageButton');
    await page.waitForSelector('#scanResults:not([hidden])');
    assert.equal((await page.textContent('#scanBadge')).trim(), 'Uncertain');
    assert.equal(await page.locator('#scanEvidence .signal-card.good').count(), 0);
    assert.equal(await page.locator('#scanEvidence .signal-card.info').count(), 2);
    assert.ok(await page.getByRole('heading', { name: 'More context needed' }).isVisible());

    await page.goto(BASE + '/tools/link');
    await page.click('#loadPhishingDemo');
    await page.click('#scanLinkButton');
    await page.waitForSelector('#scanResults:not([hidden])', { timeout: 8000 });
    assert.equal((await page.textContent('#scanBadge')).trim(), 'High risk');

    for (const tool of ['privacy', 'terms']) {
      await page.goto(BASE + '/tools/' + tool);
      await page.locator(`[data-fill="${tool}"]`).click();
      await page.locator(`[data-type="${tool}"]`).click();
      await page.waitForSelector('#trustResults.active');
      assert.ok(await page.locator('#resultSignals .signal-card').count());
      assert.match(await page.locator('#resultCaveat').textContent(), /reading aid/);
      assert.equal(await page.locator('#resultScore').count(), 0);
    }

    await page.goto(BASE + '/tools/website');
    assert.equal(await page.locator('#workspace-title').textContent(), 'Website credibility');
    assert.ok(await page.locator('#websiteInput').isVisible());

    await page.goto(BASE + '/tools/provenance');
    assert.equal(new URL(page.url()).pathname, '/dashboard');
    assert.equal(await page.locator('#authenticityUpload').count(), 0);
    await page.selectOption('#historyFilter', 'message');
    await page.locator('.history-item .score-dot.bad').waitFor();
    await page.locator('.history-item').filter({ has: page.locator('.score-dot.bad') })
      .getByRole('button', { name: 'View', exact: true }).first().click();
    await page.locator('#detailDialog[open]').waitFor();
    assert.match(await page.locator('#detailVerdict').textContent(), /High risk/);
    assert.equal(await page.locator('.detail-diagnostics').getAttribute('open'), null);
    await page.getByRole('button', { name: 'Discuss with X Lab AI' }).click();
    await page.locator('#detailDialog[open]').waitFor({ state: 'hidden' });
    await page.locator('.assistant-answer .assistant-verdict').waitFor();
    assert.match(await page.locator('.assistant-answer .assistant-verdict').textContent(), /High risk/);
    assert.equal(await page.locator('.assistant-consent').isVisible(), false);

    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ['/', '/sign-in', '/register', '/tools/message', '/dashboard']) {
        await page.goto(BASE + route, { waitUntil: 'domcontentloaded' });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        assert.ok(overflow <= 2, `${route} at ${width}px does not overflow (${overflow}px)`);
      }
    }

    assert.equal(analyticsRequests.length, 0, 'rejecting optional analytics persists across pages');
    assert.deepEqual(errors, [], `no uncaught browser errors: ${errors.join(' | ')}`);
    await page.close();
  }
);

test(
  'browser: homepage reveals content on scroll and respects reduced motion',
  { skip: !executablePath },
  async () => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(BASE);
      const caseFile = page.locator('[data-case-file]');
      assert.ok(await caseFile.evaluate((element) => element.classList.contains('reveal-ready')));
      await caseFile.scrollIntoViewIfNeeded();
      await page.waitForSelector('[data-case-file].is-visible');

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.reload();
      assert.equal(await caseFile.evaluate((element) => element.classList.contains('reveal-ready')), false);
      assert.equal(await page.locator('.signal-figure').evaluate((element) => getComputedStyle(element).animationName), 'none');
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
    } finally {
      await page.close();
    }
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

test('browser: the phone assistant uses local guidance offline and clears the tab conversation', { skip: !executablePath }, async () => {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await mobile.newPage();
    await page.goto(BASE);
    await page.click('[data-consent="essential"]');
    await page.locator('.xlab-assistant summary').click();
    await page.getByRole('link', { name: 'Sign in to use X Lab AI' }).waitFor();
    await page.fill('#assistant-question', 'What should I check in these terms?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.getByText('Sign in before starting a conversation.', { exact: true }).waitFor();
    assert.equal(await page.locator('.assistant-log').textContent(), '');

    await page.goto(BASE + '/register?next=%2F');
    await page.fill('#account-name', 'Mobile Offline');
    await page.fill('#account-email', 'mobile-offline@test.local');
    await page.fill('#account-password', 'MobileFixturePassword1');
    await page.check('[name="acceptTerms"]');
    await page.click('#account-submit');
    await page.locator('#account-continue').click();
    await page.locator('.xlab-assistant summary').click();
    await page.getByRole('button', { name: 'What should I do about a suspicious message?' }).click();
    await page.locator('.assistant-source').first().waitFor();
    assert.match(await page.locator('.assistant-status').textContent(), /local knowledge base/i);
    const submissions = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname === '/api/assistant/turn') submissions.push(request.url());
    });
    await mobile.setOffline(true);
    await page.fill('#assistant-question', 'What should I look for in the terms of a subscription?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.getByRole('link', { name: 'Terms analysis' }).waitFor();
    assert.match(await page.locator('.assistant-status').textContent(), /offline/);
    assert.deepEqual(submissions, [], 'built-in browser answers need no assistant request');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    assert.equal(await page.locator('.assistant-log').textContent(), '');
    assert.equal(await page.locator('#assistant-question').inputValue(), '');
    assert.ok(await page.locator('#assistant-question').evaluate(element => document.activeElement === element));
    assert.equal(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]
      .some(key => /assistant|conversation/i.test(key))), false);
  } finally {
    await mobile.close();
  }
});

test('browser: public beta help, status, changelog and tour work without errors', { skip: !executablePath }, async () => {
  const page = await context.newPage();
  const errors = collectErrors(page);
  try {
    await page.goto(`${BASE}/help`, { waitUntil: 'domcontentloaded' });
    assert.ok(await page.getByRole('heading', { name: /Understand the evidence/i }).isVisible());
    await page.fill('#helpSearch', 'export');
    assert.match(await page.locator('#helpSearchCount').textContent(), /match/);
    assert.ok(await page.locator('#helpEmpty').isHidden());
    await page.fill('#helpSearch', 'zzzz-no-topic');
    assert.ok(await page.locator('#helpEmpty').isVisible());

    await page.goto(`${BASE}/status`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#statusGrid .is-ok, #statusGrid .is-warn');
    assert.ok((await page.locator('#releaseVersion').textContent()).trim().length > 0);
    assert.ok(await page.locator('#statusSummary').isVisible());

    await page.goto(`${BASE}/changelog`, { waitUntil: 'domcontentloaded' });
    assert.ok(await page.getByRole('heading', { name: /2\.2\.0/i }).isVisible());

    await page.goto(`${BASE}/onboarding`, { waitUntil: 'domcontentloaded' });
    assert.ok(await page.locator('.tour-step').first().isVisible());
    await page.click('#tourNext');
    assert.ok(await page.getByRole('heading', { name: /Read evidence before the score/i }).isVisible());
    assert.match(await page.locator('#tourStatus').textContent(), /Step 2 of 5/);
    assert.deepEqual(errors, [], `no uncaught browser errors: ${errors.join(' | ')}`);
  } finally {
    await page.close();
  }
});

test('browser: founder command center renders aggregates and triages feedback', { skip: !executablePath }, async () => {
  const adminContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { 'x-country-code': 'IN' }
  });
  try {
    const page = await adminContext.newPage();
    const errors = collectErrors(page);
    await page.goto(`${BASE}/register`, { waitUntil: 'domcontentloaded' });
    await page.fill('#account-name', 'Browser Admin');
    await page.fill('#account-email', 'browser-admin@test.local');
    await page.fill('#account-password', 'BrowserAdmin1');
    await page.check('[name="acceptTerms"]');
    await page.click('#account-submit');
    await page.waitForSelector('#account-confirmation:not([hidden])');
    const verification = await page.locator('#account-verify').getAttribute('href');
    await page.goto(BASE + verification, { waitUntil: 'domcontentloaded' });
    await page.click('#verifySubmit');
    await page.getByRole('heading', { name: 'Email verified' }).waitFor();

    await page.evaluate(() =>
      fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'usability',
          rating: 4,
          message: 'The admin overview should explain empty charts before the first week of traffic.'
        })
      })
    );

    await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#adminApp:not([hidden])', { timeout: 10000 });
    assert.match(await page.locator('#metricUsers').textContent(), /\d/);
    await page.waitForSelector('#growthChart svg');
    await page.click('#geoAccountsButton');
    await page.waitForSelector('#geoMap svg');
    assert.match(await page.locator('#geoMap').textContent(), /IN|India/i);
    await page.waitForSelector('.feedback-card');
    assert.match(await page.locator('#feedbackList').textContent(), /admin overview should explain/i);

    const card = page.locator('.feedback-card').first();
    await card.locator('select').first().selectOption('in_progress');
    await card.getByRole('button', { name: 'Save triage' }).click();
    await page.waitForFunction(() =>
      document.querySelector('.feedback-card select')?.value === 'in_progress'
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, [], `no uncaught browser errors: ${errors.join(' | ')}`);
  } finally {
    await adminContext.close();
  }
});

test('browser: account pages require confirmation from the API before showing success', { skip: !executablePath }, async () => {
  const isolated = await browser.newContext();
  try {
    const page = await isolated.newPage();
    const proxyPage = route => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Static fallback page</p>' });
    await page.route('**/api/auth/login', proxyPage);
    await page.goto(BASE + '/sign-in?next=%2Ftools%2Fmessage');
    await page.click('[data-consent="essential"]');
    await page.fill('#account-email', 'test@example.test');
    await page.fill('#account-password', 'SamplePassword1');
    await page.click('#account-submit');
    await page.getByText('The account service did not confirm this request.', { exact: false }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/sign-in');

    await page.unroute('**/api/auth/login', proxyPage);
    await page.route('**/api/auth/login', route => route.fulfill({ json: { user: { id: 'fixture-account' } } }));
    await page.route('**/api/auth/me', route => route.fulfill({ json: { user: null } }));
    await page.click('#account-submit');
    await page.getByText('The sign-in session could not be confirmed.', { exact: false }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('next'), '/tools/message');

    await page.route('**/api/auth/verify-email', proxyPage);
    await page.goto(BASE + '/verify-email?token=fixture');
    await page.click('#verifySubmit');
    await page.getByText('The verification link could not be confirmed.', { exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('token'), 'fixture');

    await page.route('**/api/auth/reset-password', proxyPage);
    await page.goto(BASE + '/reset-password?token=fixture');
    await page.fill('#resetPassword', 'SamplePassword2');
    await page.fill('#resetConfirm', 'SamplePassword2');
    await page.click('#resetSubmit');
    await page.getByText('The password could not be reset.', { exact: true }).waitFor();
    assert.ok(await page.locator('#resetForm').isVisible());
  } finally {
    await isolated.close();
  }
});
