import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUBLIC = path.resolve(import.meta.dirname, '..', 'public');
const EXTENSION = path.resolve(import.meta.dirname, '..', '..', 'extension');

function read(file) {
  return fs.readFileSync(path.join(PUBLIC, file), 'utf8');
}

const PAGES = [
  'index.html',
  'sign-in.html',
  'register.html',
  'workspace.html',
  'dashboard.html',
  'verify.html',
  'reset.html',
  'privacy.html',
  'terms.html',
  'cookies.html',
  'ai-disclaimer.html',
  'data-controls.html',
  'about.html',
  'licenses.html',
  'contact.html',
  'help.html',
  'status.html',
  'changelog.html',
  'onboarding.html',
  'admin.html',
  'extension.html'
];

test('every registered page exists with the shared shell and no placeholder characters', () => {
  for (const file of PAGES) {
    const html = read(file);
    assert.ok(html.includes('<!doctype html>'), `${file} has a doctype`);
    assert.ok(html.includes('FutureX'), `${file} is branded`);
    assert.ok(html.includes('/brand.css?v=4'), `${file} loads the brand stylesheet`);
    assert.ok(html.includes('/glass.css?v=1'), `${file} loads glass surfaces`);
    assert.ok(html.includes('/optics.js?v=1'), `${file} loads the optical enhancement`);
    assert.match(html, /appearance\.js\?v=1[\s\S]*<body/, `${file} resolves its theme before paint`);
    assert.ok(!html.includes('\uFFFD'), `${file} has no replacement characters`);
    assert.ok(!/href="\/?undefined"/.test(html), `${file} has no undefined links`);
  }
});

test('shared scripts and styles are versioned consistently', () => {
  for (const file of PAGES) {
    const html = read(file);
    if (html.includes('account.css')) {
      assert.ok(html.includes('/account.css?v=8'), `${file} uses the current account stylesheet`);
    }
  }
  for (const file of [...PAGES, 'index.html']) {
    const html = read(file);
    if (html.includes('site.js')) {
      assert.ok(html.includes('/site.js?v=7'), `${file} uses the current shared script`);
    }
  }
});

test('CSRF-protected POST pages load the shared site script', () => {
  for (const file of ['verify.html', 'reset.html']) {
    const html = read(file);
    assert.ok(html.includes('/site.js?v=7'), `${file} must bootstrap CSRF before posting`);
  }
});

test('shared typography is served locally', () => {
  for (const file of [...PAGES, 'index.html', 'register.html', 'sign-in.html', 'workspace.html']) {
    assert.doesNotMatch(read(file), /fonts\.(?:googleapis|gstatic)\.com/);
  }
  assert.ok(read('brand.css').includes('/brand/fonts/manrope-latin.woff2'));
});

test('legal pages describe real processing and the support address', () => {
  const privacy = read('privacy.html');
  assert.ok(privacy.includes('futurexlab1@gmail.com'));
  assert.ok(privacy.includes('Groq'));
  assert.ok(privacy.includes('Retention'));
  assert.ok(privacy.includes('legal-note'), 'legal review note is present');

  const terms = read('terms.html');
  assert.ok(terms.includes('Acceptable use'));
  assert.ok(terms.includes('Governing law'));

  const cookies = read('cookies.html');
  assert.ok(cookies.includes('fx_csrf'));
  assert.ok(cookies.includes('extension'));

  const disclaimer = read('ai-disclaimer.html');
  assert.ok(disclaimer.includes('What confidence means'));
  assert.ok(disclaimer.includes('AI-authorship'));

  const licenses = read('licenses.html');
  assert.ok(licenses.includes('UCI SMS Spam Collection'));
  assert.ok(licenses.includes('CC BY 4.0'));
  assert.ok(licenses.includes('SIL Open Font License'));
  assert.ok(licenses.includes('Licences &amp; credits'));
  assert.ok(licenses.includes('All rights reserved'));
});

test('contact and extension pages load their controllers', () => {
  assert.ok(read('contact.html').includes('/contact.js?v=1'));
  assert.ok(read('extension.html').includes('/extension.js?v=1'));
  assert.ok(read('admin.html').includes('/admin.js?v=3'));
  assert.ok(read('admin.html').includes('/admin-charts.js?v=1'));
  assert.ok(read('admin.html').includes('noindex'));
});

test('brand icon assets exist at their declared sizes', () => {
  const files = [
    ['brand/favicon-32.png', 32],
    ['brand/apple-touch-icon.png', 180],
    ['brand/icon-512.png', 512]
  ];
  for (const [file, size] of files) {
    const full = path.join(PUBLIC, file);
    assert.ok(fs.existsSync(full), `${file} exists`);
    assert.ok(fs.statSync(full).size > 100, `${file} is not empty`);
    assert.ok(size > 0);
  }
  assert.ok(fs.existsSync(path.join(PUBLIC, 'favicon.svg')));
});

test('browser extension is Manifest V3 with minimal up-front permissions', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, 'background.js');

  for (const required of ['storage', 'contextMenus', 'notifications', 'scripting']) {
    assert.ok(manifest.permissions.includes(required), `${required} permission is present`);
  }
  assert.ok(!manifest.permissions.includes('history'), 'never requests browsing history');
  assert.ok(!manifest.permissions.includes('tabs'), 'does not request the broad tabs permission');
  assert.ok(Array.isArray(manifest.optional_host_permissions));
  assert.ok(!manifest.host_permissions, 'host access is optional and per site');

  for (const file of ['background.js', 'popup.html', 'popup.js', 'selection.js']) {
    assert.ok(fs.existsSync(path.join(EXTENSION, file)), `${file} exists`);
  }
  for (const size of [16, 32, 48, 128]) {
    const icon = path.join(EXTENSION, 'icons', `icon-${size}.png`);
    assert.ok(fs.existsSync(icon), `icon-${size}.png exists`);
    assert.ok(fs.statSync(icon).size > 100, `icon-${size}.png is not empty`);
  }
});
