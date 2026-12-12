import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright-core';
const base = 'https://futurex-lab-staging.onrender.com';
const expected = process.argv[2];
assert.match(expected ?? '', /^[0-9a-f]{40}$/, 'Pass the full deployed Git SHA as the first argument.');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(18000);
const email = 'release-qa-' + randomBytes(8).toString('hex') + '@example.com';
const password = 'SyntheticQa4!' + randomBytes(14).toString('hex');
const report = (check, status='pass') => process.stdout.write(JSON.stringify({check,status})+'\n');
let account = false;
async function call(route, body, method='POST') {
  return page.evaluate(async ({ route, body, method }) => {
    const response = await fetch(route, { method, headers: {'Content-Type':'application/json'}, body:JSON.stringify(body) });
    return { status:response.status, json:await response.json() };
  }, {route,body,method});
}
try {
  await page.goto(base, { waitUntil:'domcontentloaded', timeout:60000 });
  const health = await page.evaluate(async () => (await fetch('/api/health')).json());
  assert.equal(health.publicOrigin, base);
  assert.equal(health.storage, 'json');
  assert.equal(health.checks.storage.ok, true);
  const version = await page.evaluate(async () => (await fetch('/api/version')).json());
  assert.equal(version.commit, expected);
  assert.equal(version.engineVersion, '3.1.1');
  assert.equal(version.staging, true);
  assert.match(await page.locator('.release-label').textContent(), new RegExp(expected.slice(0, 12)));
  report('live commit ' + expected.slice(0, 12));
  assert.equal(await page.locator('main > section').count(), 6);
  let analytics = 0;
  page.on('request', req => { if (new URL(req.url()).pathname === '/api/events') analytics++; });
  await page.locator('[data-consent="custom"]').click();
  assert.equal(await page.getByRole('checkbox', { name:'Optional analytics' }).isChecked(), false);
  await page.keyboard.press('Escape');
  await page.locator('[data-consent="essential"]').click();
  assert.equal(await page.evaluate(() => fxConsent().analytics), false);
  report('redesigned homepage and cookie choices');
  await page.goto(base + '/tools/message');
  assert.equal(new URL(page.url()).pathname, '/sign-in');
  assert.equal(new URL(page.url()).searchParams.get('next'), '/tools/message');
  await page.locator('[data-auth-alternate]').click();
  await page.locator('#account-name').fill('Synthetic Release QA');
  await page.locator('#account-email').fill(email);
  await page.locator('#account-password').fill(password);
  await page.locator('[name="acceptTerms"]').check();
  const reg = page.waitForResponse(r => r.url() === base + '/api/auth/register');
  await page.click('#account-submit');
  const result = await reg;
  assert.equal(result.status(), 201);
  account = true;
  const registration = await result.json();
  assert.equal(registration.verification.emailSent, false);
  assert.equal(registration.verification.devVerificationUrl, undefined);
  await page.click('#account-continue');
  await page.waitForURL('**/tools/message');
  assert.equal((await call('/api/auth/logout', {})).status,200);
  await page.goto(base + '/tools/message');
  await page.fill('#account-email',email);
  await page.fill('#account-password',password);
  await page.click('#account-submit');
  await page.waitForURL('**/tools/message');
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal(new URL(page.url()).pathname,'/tools/message');
  report('registration, sign-in, redirect and session reload');
  const accountStyles = await context.cookies();
  assert.ok(accountStyles.some(c => c.httpOnly && c.secure && c.domain === new URL(base).hostname));
  const sms = page.waitForResponse(r => r.url() === base + '/api/analyze/message');
  await page.click('#loadScamDemo');
  await page.click('#scanMessageButton');
  const scored = await (await sms).json();
  assert.equal(scored.engine.version,'3.1.1');
  await page.waitForSelector('#scanResults:not([hidden])');
  assert.equal((await page.locator('#scanBadge').textContent()).trim(),'High risk');
  await page.locator('.xlab-assistant summary').click();
  await page.getByRole('button',{name:'Explain this report'}).click();
  assert.match(await page.locator('.assistant-answer').first().textContent(),/risk/);
  await page.keyboard.press('Escape');
  report('FTE 3.1.1 SMS analysis and evidence explanation');
  const mail = await call('/api/analyze/message',{channel:'email',input:'From: Notices <news@example.com>\nTo: Test User <qa@example.com>\nSubject: Test message only\n\nThis is a synthetic email to exercise the analysis flow. Please review the attached exercise description before Friday.'});
  assert.equal(mail.status,200);
  assert.equal(mail.json.engine.version,'3.1.1');
  assert.equal(mail.json.analysis.metrics.channel,'email');
  report('email analysis');
  await page.goto(base+'/tools/link');
  await page.click('#loadPhishingDemo');
  await page.click('#scanLinkButton');
  await page.waitForSelector('#scanResults:not([hidden])');
  report('URL assessment');
  for (const tool of ['privacy','terms']) {
    await page.goto(base+'/tools/'+tool);
    await page.click(`[data-fill="${tool}"]`);
    await page.click(`[data-type="${tool}"]`);
    await page.waitForSelector('#trustResults.active');
    assert.ok(await page.locator('#resultSignals .signal-card').count());
    report(tool+' analysis');
  }
  await page.goto(base+'/tools/website');
  await page.fill('#websiteInput',base+'/privacy');
  const website = page.waitForResponse(r => r.url() === base+'/api/analyze/website', {timeout:30000});
  await page.click('[data-type="website"]');
  const web = await website;
  assert.ok(web.ok(), 'Website assessment returned HTTP ' + web.status());
  await page.waitForSelector('#trustResults.active');
  report('website assessment');
  await page.goto(base+'/dashboard');
  await page.waitForSelector('#dashApp:not([hidden])');
  assert.equal((await page.textContent('#navName')).trim(),'Synthetic Release QA');
  await page.locator('.history-item').first().waitFor();
  for (const width of [1440,768,390]) {
    await page.setViewportSize({width,height:850});
    for(const route of ['/', '/sign-in', '/register', '/tools/message','/dashboard']) {
      await page.goto(base+route,{waitUntil:'domcontentloaded'});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 2),route+' at '+width);
    }
  }
  assert.equal(analytics,0);
  report('dashboard, saved evidence, responsive pages and consent persistence');
  const extension = await call('/api/extension/tokens',{label:'Synthetic staging compatibility smoke'});
  assert.equal(extension.status,201);
  try {
    const status = await page.evaluate(async (token) => (await fetch('/api/analyze/link', {
      method:'POST',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({input:'https://example.com',consent:{linkReputation:false}})
    })).status, extension.json.token);
    assert.equal(status,200);
    report('desktop and Trust Lens bearer API contract');
  } finally {
    assert.equal((await call('/api/extension/tokens/'+extension.json.record.id,undefined,'DELETE')).status,200);
  }
  const recovery = await call('/api/auth/forgot-password',{email});
  assert.equal(recovery.status,503);
  report('real verification and password recovery','not configured on isolated staging');
} finally {
  if(account) {
    try {
      const result=await call('/api/profile',{password},'DELETE');
      report('synthetic account cleanup',result.status===200?'pass':'HTTP '+result.status);
    } catch { report('synthetic account cleanup','unavailable'); }
  }
  await browser.close();
}
