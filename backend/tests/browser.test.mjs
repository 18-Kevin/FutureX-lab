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
  'browser: homepage interactions follow pointer, keyboard and reduced motion preferences',
  { skip: !executablePath },
  async () => {
    const page = await context.newPage();
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(BASE);
      await page.getByRole('button', { name: 'Cookie settings' }).first().click();
      const analytics = page.getByRole('checkbox', { name: 'Optional analytics' });
      const thumb = () => analytics.evaluate(input => getComputedStyle(input.nextElementSibling, '::after').scale);
      const bounds = await analytics.boundingBox();
      await page.mouse.move(bounds.x + 8, bounds.y + 8);
      await page.mouse.down();
      await page.waitForFunction(() => getComputedStyle(document.querySelector('#consentAnalytics + span'), '::after').scale !== 'none');
      await page.mouse.up();
      assert.equal(await analytics.isChecked(), true);
      await page.keyboard.press('Escape');

      const magnet = page.locator('[data-magnetic]');
      await magnet.scrollIntoViewIfNeeded();
      const button = await magnet.boundingBox();
      await page.mouse.move(button.x + button.width * .8, button.y + button.height * .65);
      assert.notEqual(await magnet.evaluate(el => el.style.getPropertyValue('--magnet-x')), '');
      const tilt = page.locator('[data-velocity-tilt]');
      const illustration = await tilt.boundingBox();
      await page.mouse.move(illustration.x + 24, illustration.y + 26);
      await page.mouse.move(illustration.x + 90, illustration.y + 52);
      assert.notEqual(await tilt.getAttribute('data-tilting'), null);

      const tabs = page.locator('.case-tabs');
      const position = () => tabs.evaluate(el => parseInt(el.style.getPropertyValue('--pill-x'), 10));
      const first = await position();
      await page.getByRole('button', { name: 'Fine print' }).press('Enter');
      assert.ok(await position() > first);
      await page.locator('#case-terms').waitFor();

      await page.setViewportSize({ width: 320, height: 750 });
      const tools = page.locator('.product-tools summary');
      await tools.press('Enter');
      const menu = page.locator('.product-menu');
      await page.waitForFunction(() => document.querySelector('.product-menu').style.getPropertyValue('--menu-origin'));
      await menu.locator('a').first().focus();
      const popup = await menu.boundingBox();
      assert.ok(popup.x >= 0 && popup.x + popup.width <= 320);
      await page.keyboard.press('Escape');
      assert.ok(await tools.evaluate(el => el === document.activeElement));

      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await tabs.evaluate(el => getComputedStyle(el, '::before').transitionDuration), '0s');
      await page.getByRole('button', { name: 'Cookie settings' }).first().click();
      assert.equal(await thumb(), 'none');
      assert.equal(await analytics.isChecked(), false, 'cancelled consent changes stay unsaved');
    } finally {
      await page.close();
    }
  }
);

test('browser: dashboard loading, rating and hold-to-clear controls', { skip: !executablePath }, async () => {
  const isolated = await browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch: true });
  try {
    const page = await isolated.newPage();
    await page.goto(BASE);
    await page.click('[data-consent="essential"]');
    const status = await page.evaluate(async () => (await fetch('/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Interaction Tester', email: 'interaction@test.local', password: 'BrowserPass2', acceptTerms: true })
    })).status);
    assert.equal(status, 201);

    let finishScan;
    const scanPending = new Promise(resolve => { finishScan = resolve; });
    await page.route('**/api/analyze/message', async route => { await scanPending; await route.continue(); });
    await page.goto(BASE + '/tools/message');
    await page.click('#loadScamDemo');
    const scanButton = page.locator('#scanMessageButton');
    await scanButton.click();
    await page.locator('#scanMessageButton[aria-busy="true"]').waitFor();
    assert.ok(await scanButton.isDisabled());
    assert.equal(await scanButton.evaluate(el => getComputedStyle(el, '::after').animationName), 'button-progress');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await scanButton.evaluate(el => getComputedStyle(el, '::after').animationName), 'none');
    finishScan();
    await page.locator('#scanResults:not([hidden])').waitFor();
    assert.equal(await scanButton.getAttribute('aria-busy'), null);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    let finishHistory;
    const historyPending = new Promise(resolve => { finishHistory = resolve; });
    await page.route('**/api/history?**', async route => { await historyPending; await route.continue(); });
    await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded' });
    await page.locator('.history-skeleton').first().waitFor();
    assert.equal(await page.locator('#historyList').getAttribute('aria-busy'), 'true');
    finishHistory();
    await page.locator('#historyList[aria-busy="false"] .history-item:not(.history-skeleton)').first().waitFor();
    assert.equal(await page.locator('.history-skeleton').count(), 0);
    const search = page.locator('#historySearch');
    const idleWidth = (await search.boundingBox()).width;
    await search.focus();
    await page.waitForFunction(width => document.querySelector('#historySearch').offsetWidth > width + 15, idleWidth);

    const heart = page.getByRole('button', { name: 'Give a 5 out of 5 rating' });
    const rating = page.locator('#feedbackRating');
    await heart.press('Enter');
    assert.equal(await rating.inputValue(), '5');
    assert.equal(await heart.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.heart-fill').evaluate(el => getComputedStyle(el).animationName), 'heart-liquid');
    await rating.selectOption('4');
    assert.equal(await heart.getAttribute('aria-pressed'), 'false');

    let deletes = 0;
    page.on('request', request => {
      if (request.method() === 'DELETE' && new URL(request.url()).pathname === '/api/history') deletes++;
    });
    const clear = page.locator('#clearHistory');
    const hold = page.getByRole('button', { name: 'Clear saved reports' });
    await clear.click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'historyCancel');
    await hold.click();
    assert.equal(deletes, 0, 'a short click cannot delete history');
    await page.keyboard.press('Escape');
    assert.ok(await clear.evaluate(el => el === document.activeElement));

    await clear.click();
    const target = await hold.boundingBox();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
    await page.mouse.down();
    await page.locator('#historyHold[data-armed]').waitFor();
    assert.equal(deletes, 0, 'holding does not delete until release');
    await page.mouse.move(target.x - 5, target.y - 5);
    await page.mouse.up();
    assert.equal(deletes, 0, 'moving outside cancels the hold');
    assert.equal(await hold.getAttribute('data-armed'), null);

    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
    await page.mouse.down();
    await page.locator('#historyHold[data-armed]').waitFor();
    const deleted = page.waitForResponse(response => response.request().method() === 'DELETE' && new URL(response.url()).pathname === '/api/history');
    await page.mouse.up();
    assert.ok((await deleted).ok());
    assert.equal(deletes, 1);
    await page.locator('#historyList .empty').waitFor();

    await clear.click();
    const keyboardDelete = page.waitForResponse(response => response.request().method() === 'DELETE' && new URL(response.url()).pathname === '/api/history');
    await hold.press('Enter');
    assert.ok((await keyboardDelete).ok());
    assert.equal(deletes, 2);

    await page.setViewportSize({ width: 390, height: 844 });
    const touch = await isolated.newCDPSession(page);
    await clear.tap();
    const touchBounds = await hold.boundingBox();
    const center = { x: touchBounds.x + touchBounds.width / 2, y: touchBounds.y + touchBounds.height / 2 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
    await page.locator('#historyHold[data-armed]').waitFor();
    const touchDelete = page.waitForResponse(response => response.request().method() === 'DELETE' && new URL(response.url()).pathname === '/api/history');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.ok((await touchDelete).ok());
    assert.equal(deletes, 3);
    await touch.detach();
  } finally {
    await isolated.close();
  }
});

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

test('browser: glass illustration, touch theme choice and optional preference storage', { skip: !executablePath }, async () => {
  const isolated = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce'
  });
  try {
    const page = await isolated.newPage();
    const errors = collectErrors(page);
    const theme = () => page.locator('html').getAttribute('data-theme');
    const saved = () => page.evaluate(() => localStorage.getItem('fx_theme_v1'));
    await page.goto(BASE);
    await page.locator('.signal-figure.rendered canvas').waitFor();
    assert.equal(await theme(), 'dark');
    const checkGlass = async dark => {
      await page.waitForFunction(expectedDark => {
        const sky = document.querySelector('.spectrum');
        const lens = document.querySelector('.signal-figure canvas');
        if (!lens || Math.abs(sky.width - sky.clientWidth) > 1) return false;
        const red = sky.getContext('2d').getImageData(2, 2, 1, 1).data[0];
        const shield = lens.getContext('2d').getImageData(lens.width / 2, lens.height / 2, 1, 1);
        return (red < 100) === expectedDark && shield.data[3] === 255;
      }, dark, { timeout: 12000 });
    };
    await checkGlass(true);
    await page.getByRole('button', { name: 'Switch to light mode' }).tap();
    assert.equal(await theme(), 'light');
    await checkGlass(false);
    await page.setViewportSize({ width: 844, height: 390 });
    await checkGlass(false);
    await page.setViewportSize({ width: 390, height: 844 });
    await checkGlass(false);
    assert.equal(await saved(), null, 'the switch works before storage consent');
    await page.locator('[data-consent="custom"]').tap();
    await page.getByRole('checkbox', { name: 'Interface preferences' }).tap();
    await page.locator('[data-consent-save]').tap();
    assert.equal(await saved(), 'light');
    await page.goto(BASE + '/privacy');
    assert.equal(await theme(), 'light', 'the other header shares the saved appearance');
    await page.getByRole('button', { name: 'Cookie settings' }).first().tap();
    await page.locator('[data-consent-reject]').tap();
    assert.equal(await saved(), null, 'revocation clears the saved choice');
    await page.goto(BASE + '/sign-in');
    assert.equal(await theme(), 'dark', 'the device preference applies again');
    await page.locator('.theme-switch').press('Enter');
    assert.equal(await theme(), 'light');
    assert.equal(await saved(), null);
    assert.deepEqual(errors, []);
  } finally {
    await isolated.close();
  }
});
