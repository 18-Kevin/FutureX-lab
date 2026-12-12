import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { build } from 'esbuild';
import { ENGINE_VERSION } from '../../shared/detection/index.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EXTENSION = path.join(ROOT, 'extension');

async function loadBundle() {
  const outfile = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-extension-')),
    'futurex-engine.js'
  );
  await build({
    entryPoints: [path.join(EXTENSION, 'engine-entry.js')],
    outfile,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome110'],
    logLevel: 'silent'
  });

  const code = fs.readFileSync(outfile, 'utf8');
  const sandbox = {
    console,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    crypto: globalThis.crypto
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { engine: sandbox.FutureXEngine, code };
}

test('extension manifest is MV3 with a bounded permission set', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(
    [...manifest.permissions].sort(),
    ['activeTab', 'contextMenus', 'notifications', 'scripting', 'storage']
  );
  assert.deepEqual(manifest.optional_host_permissions, ['http://*/*', 'https://*/*']);
  assert.equal(manifest.background.service_worker, 'background.js');
  assert.equal(manifest.action.default_popup, 'popup.html');
  assert.ok(!('content_scripts' in manifest), 'policy scanning runs only on request');
});

test('extension pages load the bundled engine and no remote scripts', () => {
  const popup = fs.readFileSync(path.join(EXTENSION, 'popup.html'), 'utf8');
  const background = fs.readFileSync(path.join(EXTENSION, 'background.js'), 'utf8');

  assert.match(popup, /<script src="vendor\/futurex-engine\.js"><\/script>/);
  assert.match(popup, /<script src="popup\.js"><\/script>/);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(popup), 'popup must not use inline scripts');
  assert.ok(!/\bhttps?:\/\/[^"' ]+\.js\b/i.test(popup), 'popup must not reference remote scripts');
  assert.match(background, /importScripts\('vendor\/futurex-engine\.js'\)/);
});

test('Trust Lens exposes help, status and keyboard-accessible recovery links', () => {
  const popup = fs.readFileSync(path.join(EXTENSION, 'popup.html'), 'utf8');
  const script = fs.readFileSync(path.join(EXTENSION, 'popup.js'), 'utf8');

  assert.match(popup, /id="helpLink"/);
  assert.match(popup, /id="statusLink"/);
  assert.match(popup, /id="privacyLink"/);
  assert.match(popup, /aria-label="Account not connected"/);
  assert.match(popup, /id="mainPanel" hidden tabindex="-1"/);
  assert.match(popup, /:focus-visible/);
  assert.match(popup, /Local link and selected-text checks work without an account/);
  assert.match(script, /openConfiguredPage\('\/help'\)/);
  assert.match(script, /openConfiguredPage\('\/status'\)/);
  assert.match(script, /mainPanel\.focus\(\)/);
});

test('extension entry scripts parse as standalone files', () => {
  for (const file of ['api-origin.js', 'background.js', 'popup.js', 'selection.js']) {
    execFileSync(process.execPath, ['--check', path.join(EXTENSION, file)], {
      stdio: 'pipe'
    });
  }
});

test('bundled engine runs offline and keeps the shared verdict contract', async () => {
  const { engine } = await loadBundle();
  assert.ok(engine, 'bundle must expose FutureXEngine');
  assert.equal(engine.version, ENGINE_VERSION);

  const scam = engine.detectMessage(
    'URGENT: your account will be suspended. Confirm your password and one-time code at http://paypal-secure-login.xyz/verify within 24 hours.'
  );
  assert.equal(scam.verdict, 'high');
  assert.ok(scam.score >= 58);
  assert.ok(scam.evidence.length >= 3);
  assert.equal(scam.kind, 'message');

  const benign = engine.detectMessage('See you at the library at six. Bring the notes from class.');
  assert.notEqual(benign.verdict, 'high');

  const phishing = engine.detectLink('http://paypa1-secure-login.top/account/verify');
  assert.equal(phishing.verdict, 'high');
  assert.equal(phishing.kind, 'link');
  assert.ok(phishing.evidence.some((item) => item.id === 'url-lookalike'));

  const plain = engine.detectLink('https://example.com/news');
  assert.notEqual(plain.verdict, 'high');
});

test('extension accepts HTTPS or a local HTTP API origin', () => {
  const context = vm.createContext({ URL });
  vm.runInContext(fs.readFileSync(path.join(EXTENSION, 'api-origin.js'), 'utf8'), context);
  assert.equal(context.FutureXApiOrigin('https://futurex.example/'), 'https://futurex.example');
  assert.equal(context.FutureXApiOrigin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
  for (const invalid of ['http://futurex.example', 'https://user@futurex.example', 'https://futurex.example/subpath']) {
    assert.throws(() => context.FutureXApiOrigin(invalid));
  }
});

test('Trust Lens sends selected policy URLs to the correct analyzer and ignores unsupported kinds', async () => {
  let invoke;
  const urls = [];
  const context = vm.createContext({ URL, AbortSignal, console, importScripts() {},
    FutureXApiOrigin: base => base,
    chrome: {
      runtime: { onInstalled: { addListener() {} }, onMessage: { addListener(handler) { invoke = handler; } } },
      contextMenus: { onClicked: { addListener() {} } },
      storage: { local: { async get() { return { apiBase: 'https://example.com', token: 'fixture' }; } } }
    },
    async fetch(url) { urls.push(url); return { ok: true, async json() { return { analysis: {} }; } }; }
  });
  vm.runInContext(fs.readFileSync(path.join(EXTENSION, 'background.js'), 'utf8'), context);
  const send = kind => new Promise(resolve => invoke({ type: 'ANALYZE_POLICY_URL', kind,
    url: 'https://example.org/policy' }, {}, resolve));
  assert.equal((await send('Privacy')).ok, true);
  assert.equal((await send('Terms')).ok, true);
  assert.equal((await send('Cookie')).ok, false);
  assert.deepEqual(urls, ['https://example.com/api/analyze/privacy', 'https://example.com/api/analyze/terms']);
});
