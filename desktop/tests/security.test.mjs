import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeApiBase } from '../src/sync.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

test('API addresses require HTTPS except for localhost', () => {
  assert.equal(normalizeApiBase('https://futurex.example/'), 'https://futurex.example');
  assert.equal(normalizeApiBase('https://futurex.example/base/'), 'https://futurex.example/base');
  assert.equal(normalizeApiBase('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(normalizeApiBase('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');

  assert.throws(() => normalizeApiBase('http://futurex.example'), /HTTPS/);
  assert.throws(() => normalizeApiBase('ftp://futurex.example'), /https/);
  assert.throws(() => normalizeApiBase('https://user:pass@futurex.example'), /credentials/);
  assert.throws(() => normalizeApiBase('not a url'), /valid URL/);
  assert.throws(() => normalizeApiBase(''), /API address/);
});

test('the renderer is sandboxed with a strict local CSP', () => {
  const main = fs.readFileSync(path.join(ROOT, 'src', 'main.mjs'), 'utf8');
  const preload = fs.readFileSync(path.join(ROOT, 'src', 'preload.cjs'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');

  assert.match(main, /contextIsolation:\s*true/);
  assert.match(main, /nodeIntegration:\s*false/);
  assert.match(main, /sandbox:\s*true/);
  assert.match(main, /setPermissionRequestHandler/);
  assert.match(main, /path\.join\(here, 'preload\.cjs'\)/);

  assert.match(
    html,
    /default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'/
  );
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'no inline scripts');
  assert.ok(!/\bhttps?:\/\/[^"' ]+\.js\b/i.test(html), 'no remote scripts');
  assert.ok(!/\bipcRenderer\b/.test(renderer), 'renderer must use the narrow preload bridge');
  assert.ok(!/\brequire\(/.test(renderer), 'renderer must not use Node require');

  assert.match(preload, /contextBridge\.exposeInMainWorld\('futurex'/);
  assert.ok(!/exposeInMainWorld\('futurex',\s*ipcRenderer/.test(preload));
});

test('clipboard and file access require explicit user actions', () => {
  const main = fs.readFileSync(path.join(ROOT, 'src', 'main.mjs'), 'utf8');
  assert.match(main, /globalShortcut\.register\('CommandOrControl\+Shift\+F'/);
  assert.ok(!/setInterval\([^)]*clipboard/i.test(main), 'clipboard must not be polled');
  assert.ok(!/readText\(\)/.test(main) || /resultForClipboard/.test(main));
  assert.match(main, /dialog\.showOpenDialog/);
  assert.match(main, /pickedFiles\.get/);
  assert.ok(!/fs\.readFileSync\(payload\.path/.test(main), 'renderer must not supply arbitrary paths');
});
