import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesktopStore } from '../src/store.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-desktop-'));
}

const fakeEncryption = {
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from(`enc:${Buffer.from(value, 'utf8').toString('base64')}`, 'utf8'),
  decryptString: (buffer) =>
    Buffer.from(buffer.toString('utf8').replace(/^enc:/, ''), 'base64').toString('utf8')
};

test('settings persist without secrets', () => {
  const dir = tempDir();
  const store = new DesktopStore(dir);
  assert.equal(store.settings.apiBase, 'http://localhost:3000');

  store.updateSettings({ notify: false, locale: 'de', apiBase: 'https://futurex.example', onboardingDone: true });
  const reloaded = new DesktopStore(dir);
  assert.equal(reloaded.settings.notify, false);
  assert.equal(reloaded.settings.locale, 'de');
  assert.equal(reloaded.settings.apiBase, 'https://futurex.example');
  assert.equal(reloaded.settings.onboardingDone, true);
  assert.equal(reloaded.updateSettings({ onboardingDone: 'yes' }).onboardingDone, true);

  const raw = fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');
  assert.ok(!/token/i.test(raw), 'settings must not contain a token field');
  assert.equal(new DesktopStore(dir).updateSettings({ locale: 'xx' }).locale, 'de');
});

test('tokens are encrypted at rest when OS encryption is available', () => {
  const dir = tempDir();
  const store = new DesktopStore(dir, { encryption: fakeEncryption });
  assert.equal(store.encryptionAvailable, true);
  assert.equal(store.hasToken(), false);

  store.setToken('fx_ext_example_token_value_123456');
  assert.equal(store.hasToken(), true);
  assert.equal(store.tokenPersisted, true);

  const raw = fs.readFileSync(path.join(dir, 'token.bin'), 'utf8');
  assert.ok(raw.startsWith('enc:'), 'token file must be encrypted');
  assert.ok(!raw.includes('fx_ext_'), 'plaintext token must not reach disk');

  const reloaded = new DesktopStore(dir, { encryption: fakeEncryption });
  assert.equal(reloaded.getToken(), 'fx_ext_example_token_value_123456');

  reloaded.clearToken();
  assert.equal(reloaded.hasToken(), false);
  assert.equal(fs.existsSync(path.join(dir, 'token.bin')), false);
});

test('tokens stay in memory when OS encryption is unavailable', () => {
  const dir = tempDir();
  const store = new DesktopStore(dir, { encryption: null });
  assert.equal(store.encryptionAvailable, false);

  store.setToken('fx_ext_memory_only_token_123456');
  assert.equal(store.hasToken(), true);
  assert.equal(store.tokenPersisted, false);
  assert.equal(fs.existsSync(path.join(dir, 'token.bin')), false);

  const reloaded = new DesktopStore(dir, { encryption: null });
  assert.equal(reloaded.hasToken(), false);
});
