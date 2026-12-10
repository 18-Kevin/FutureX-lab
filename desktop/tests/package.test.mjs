import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('installer configuration is a per-user NSIS x64 build that preserves data', () => {
  assert.equal(pkg.build.appId, 'com.futurexlab.desktop');
  assert.equal(pkg.build.win.target[0].target, 'nsis');
  assert.deepEqual(pkg.build.win.target[0].arch, ['x64']);
  assert.equal(pkg.build.nsis.oneClick, false);
  assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, true);
  assert.equal(pkg.build.nsis.deleteAppDataOnUninstall, false);
  assert.equal(pkg.build.win.artifactName, 'FutureX-Lab-Setup-${version}-x64.${ext}');
});

test('packaged files include the offline engine, renderer and assets', () => {
  for (const expected of ['src/**/*', 'renderer/**/*', 'build/**/*', 'assets/**/*']) {
    assert.ok(pkg.build.files.includes(expected), `missing packaged path: ${expected}`);
  }
  assert.equal(pkg.main, 'src/main.mjs');
  assert.ok(fs.existsSync(path.join(ROOT, 'build', 'engine.mjs')), 'engine bundle must be built first');

  for (const asset of ['icon.png', 'tray.png']) {
    const file = path.join(ROOT, 'assets', asset);
    assert.ok(fs.existsSync(file), `missing asset: ${asset}`);
    const header = fs.readFileSync(file).subarray(0, 8);
    assert.deepEqual([...header.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${asset} must be a PNG`);
  }
});

test('production dependencies stay small and update support is declared', () => {
  assert.deepEqual(Object.keys(pkg.dependencies), ['electron-updater']);
  assert.ok(!('electron' in pkg.dependencies), 'Electron belongs in devDependencies');
  assert.equal(pkg.license, 'UNLICENSED');
});

test('licence and attribution documents ship with the installer', () => {
  const resources = pkg.build.extraResources.map((entry) => entry.to);
  assert.deepEqual(resources, ['LICENSE.txt', 'NOTICE.txt', 'THIRD_PARTY_NOTICES.md']);
  for (const entry of pkg.build.extraResources) {
    assert.ok(fs.existsSync(path.join(ROOT, entry.from)), `missing licence document: ${entry.from}`);
  }
});
