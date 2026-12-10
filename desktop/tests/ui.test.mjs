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

test('desktop UI runs local message, link and writing-style checks', async (t) => {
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

    await window.click('#demoButton');
    await window.click('#scanLocalButton');
    await window.waitForSelector('#scanResult:not([hidden])', { timeout: 15000 });
    assert.match(await window.textContent('#scanResult .result-verdict strong'), /High risk/);
    assert.ok(Number(await window.textContent('#scanResult .result-score b')) >= 58);
    assert.ok((await window.locator('#scanResult .result-grid li').count()) >= 3);
    assert.match(await window.textContent('#scanResult .result-caveat'), /not a guarantee|not proof/i);

    await window.click('[data-scan-mode="link"]');
    await window.click('#demoButton');
    await window.click('#scanLocalButton');
    await window.waitForFunction(() => {
      const value = document.querySelector('#scanResult .result-verdict strong');
      return value && /High risk/.test(value.textContent || '');
    }, { timeout: 15000 });

    await window.click('[data-scan-mode="style"]');
    await window.click('#demoButton');
    await window.click('#scanLocalButton');
    await window.waitForFunction(() => {
      const value = document.querySelector('#scanResult .result-score b');
      return value && value.textContent !== '—';
    }, { timeout: 15000 });
    assert.match(await window.textContent('#scanResult'), /authorship attribution/i);

    await window.click('.nav-item[data-view="settings"]');
    assert.match(await window.textContent('#tokenStorageNote'), /encrypted|memory/i);
    assert.equal(await window.locator('#disconnectButton').isVisible(), false);
  } finally {
    await application.close();
  }
});
