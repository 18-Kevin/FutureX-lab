import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { ENGINE_VERSION } from '../../shared/detection/index.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PATH_FILE = path.join(ROOT, 'node_modules', 'electron', 'path.txt');

function electronExecutable() {
  if (!fs.existsSync(PATH_FILE)) return '';
  const relative = fs.readFileSync(PATH_FILE, 'utf8').trim();
  const executable = path.join(ROOT, 'node_modules', 'electron', 'dist', relative);
  return fs.existsSync(executable) ? executable : '';
}

test('desktop UI runs local message and link checks with no retired media entry points', async (t) => {
  const executablePath = electronExecutable();
  if (!executablePath) {
    t.skip('Electron binary is not installed; run npm install and relaunch once.');
    return;
  }

  const application = await electron.launch({
    executablePath,
    args: [ROOT],
    cwd: ROOT,
    env: {
      ...process.env,
      FUTUREX_TEST: '1',
      FUTUREX_USER_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'futurex-ui-'))
    }
  });

  try {
    const window = await application.firstWindow();
    await window.waitForSelector('#engineVersion', { timeout: 20000 });
    assert.equal((await window.textContent('#engineVersion')).trim(), ENGINE_VERSION);

    assert.ok(await window.locator('#onboardingPanel').isVisible(), 'first run shows the welcome guide');
    await window.click('#onboardingExample');
    assert.match(await window.inputValue('#messageInput'), /royalmail-redelivery/i);
    await window.click('#onboardingDismiss');
    assert.equal(await window.locator('#onboardingPanel').isVisible(), false);

    await window.click('#offlineHelp summary');
    assert.ok(await window.locator('#offlineHelp').getAttribute('open') !== null, 'offline help opens');
    assert.match(await window.textContent('#offlineHelp'), /work offline|works offline/i);

    await window.click('#demoButton');
    await window.click('#scanLocalButton');
    await window.waitForSelector('#scanResult:not([hidden])', { timeout: 15000 });
    assert.match(await window.textContent('#scanResult .result-verdict strong'), /High risk/);
    assert.ok(Number(await window.textContent('#scanResult .result-score b')) >= 58);
    assert.ok((await window.locator('#scanResult .result-grid li').count()) >= 3);
    assert.match(await window.textContent('#scanResult .result-caveat'), /not a guarantee|not proof/i);

    await window.getByRole('tab', { name: 'Message' }).focus();
    await window.keyboard.press('ArrowRight');
    assert.equal(await window.getByRole('tab', { name: 'Link' }).getAttribute('aria-selected'), 'true');
    assert.equal(await window.evaluate(() => document.activeElement.id), 'linkTab');
    await window.click('#demoButton');
    await window.click('#scanLocalButton');
    await window.waitForFunction(() => {
      const value = document.querySelector('#scanResult .result-verdict strong');
      return value && /High risk/.test(value.textContent || '');
    }, { timeout: 15000 });

    assert.equal(await window.locator('[data-scan-mode="style"], [data-view="files"]').count(), 0);
    await window.click('.nav-item[data-view="history"]');
    assert.equal(await window.evaluate(() => document.activeElement.id), 'viewTitle');
    assert.match(await window.textContent('#viewTitle'), /Saved analysis history/);

    await window.click('.nav-item[data-view="settings"]');
    assert.match(await window.textContent('#tokenStorageNote'), /encrypted|memory/i);
    assert.match(await window.textContent('#syncState'), /local checks only/i);
    assert.match(await window.textContent('#tokenState'), /credential store|session only/i);
    assert.equal(await window.locator('#disconnectButton').isVisible(), false);
    assert.equal(await window.locator('#testConnection').isVisible(), false);
    await window.click('#showOnboarding');
    assert.ok(await window.locator('#onboardingPanel').isVisible(), 'the guide can be reopened from settings');
  } finally {
    await application.close();
  }
});
