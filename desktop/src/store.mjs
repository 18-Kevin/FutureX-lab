/*
 * Local settings and credential storage for the desktop app.
 *
 * - Settings are non-secret and live in userData/settings.json.
 * - The API token is encrypted with the operating system's credential store
 *   through Electron safeStorage (DPAPI on Windows). If encryption is not
 *   available the token is kept in memory for the session and never written to
 *   disk in plaintext.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_SETTINGS = Object.freeze({
  apiBase: 'http://localhost:3000',
  notify: true,
  saveByDefault: false,
  locale: 'en',
  onboardingDone: false
});

const LOCALES = new Set(['en', 'hi', 'de', 'ar']);

function cleanSettings(current, patch = {}) {
  const next = { ...current };

  if (typeof patch.apiBase === 'string' && patch.apiBase.trim()) {
    next.apiBase = patch.apiBase.trim().slice(0, 500);
  }
  if (typeof patch.notify === 'boolean') next.notify = patch.notify;
  if (typeof patch.saveByDefault === 'boolean') next.saveByDefault = patch.saveByDefault;
  if (typeof patch.locale === 'string' && LOCALES.has(patch.locale)) next.locale = patch.locale;
  if (typeof patch.onboardingDone === 'boolean') next.onboardingDone = patch.onboardingDone;

  return next;
}

export class DesktopStore {
  constructor(directory, { encryption = null } = {}) {
    this.directory = directory;
    this.encryption = encryption;
    this.settingsFile = path.join(directory, 'settings.json');
    this.tokenFile = path.join(directory, 'token.bin');
    this.memoryToken = '';
    this.settings = { ...DEFAULT_SETTINGS };

    fs.mkdirSync(directory, { recursive: true });
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'));
      this.settings = cleanSettings({ ...DEFAULT_SETTINGS }, raw);
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
    }
  }

  updateSettings(patch) {
    this.settings = cleanSettings(this.settings, patch);
    const temporary = `${this.settingsFile}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(this.settings, null, 2) + '\n', 'utf8');
    fs.renameSync(temporary, this.settingsFile);
    return this.settings;
  }

  get encryptionAvailable() {
    try {
      return Boolean(this.encryption?.isEncryptionAvailable?.());
    } catch {
      return false;
    }
  }

  get tokenPersisted() {
    return fs.existsSync(this.tokenFile);
  }

  setToken(token) {
    const value = String(token || '').trim();
    this.memoryToken = value;

    if (!value) {
      this.clearToken();
      return;
    }

    if (!this.encryptionAvailable) {
      fs.rmSync(this.tokenFile, { force: true });
      return;
    }

    const encrypted = this.encryption.encryptString(value);
    fs.writeFileSync(this.tokenFile, encrypted, { mode: 0o600 });
  }

  getToken() {
    if (this.memoryToken) return this.memoryToken;
    if (!this.encryptionAvailable || !fs.existsSync(this.tokenFile)) return '';

    try {
      const encrypted = fs.readFileSync(this.tokenFile);
      const token = this.encryption.decryptString(encrypted).trim();
      this.memoryToken = token;
      return token;
    } catch {
      fs.rmSync(this.tokenFile, { force: true });
      return '';
    }
  }

  hasToken() {
    return Boolean(this.getToken());
  }

  clearToken() {
    this.memoryToken = '';
    fs.rmSync(this.tokenFile, { force: true });
  }
}
