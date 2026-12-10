/*
 * Builds the Trust Lens shared-engine bundle and Chrome/Edge store packages.
 * Usage (from backend/): npm run build:extension
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..', '..');
const extensionDir = path.join(root, 'extension');
const vendorDir = path.join(extensionDir, 'vendor');
const distDir = path.join(root, 'dist');
const version = JSON.parse(fs.readFileSync(path.join(extensionDir, 'manifest.json'), 'utf8')).version;

fs.mkdirSync(vendorDir, { recursive: true });
await build({
  entryPoints: [path.join(extensionDir, 'engine-entry.js')],
  outfile: path.join(vendorDir, 'futurex-engine.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110'],
  charset: 'utf8',
  legalComments: 'inline',
  logLevel: 'warning'
});
console.log('Bundled shared detection engine for the extension.');

const FILES = [
  'manifest.json',
  'background.js',
  'api-origin.js',
  'popup.html',
  'popup.js',
  'policy.js',
  'policy.css',
  'selection.js',
  'NOTICE.txt',
  'icons',
  'vendor'
];

function copyRecursive(source, target) {
  const stats = fs.statSync(source);
  if (stats.isDirectory()) {
    fs.mkdirSync(target, { recursive: true });
    for (const entry of fs.readdirSync(source)) copyRecursive(path.join(source, entry), path.join(target, entry));
  } else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
  }
}

function buildTarget(id, manifestPatch = {}) {
  const targetDir = path.join(distDir, `extension-${id}`);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const file of FILES) {
    copyRecursive(path.join(extensionDir, file), path.join(targetDir, file));
  }

  if (Object.keys(manifestPatch).length) {
    const manifestPath = path.join(targetDir, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, ...manifestPatch }, null, 2) + '\n');
  }

  return targetDir;
}

const chromeDir = buildTarget('chrome');
const edgeDir = buildTarget('edge', { name: 'FutureX Lab — Trust Lens for Edge' });

function zip(directory, destination) {
  fs.rmSync(destination, { force: true });
  if (process.platform === 'win32') {
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Compress-Archive -Path '${directory}\\*' -DestinationPath '${destination}' -Force`
      ],
      { stdio: 'inherit' }
    );
  } else {
    execFileSync('zip', ['-qr', destination, '.'], { cwd: directory, stdio: 'inherit' });
  }
}

const chromeZip = path.join(distDir, `futurex-trust-lens-chrome-${version}.zip`);
const edgeZip = path.join(distDir, `futurex-trust-lens-edge-${version}.zip`);
zip(chromeDir, chromeZip);
zip(edgeDir, edgeZip);

console.log(`Chrome package: ${path.relative(root, chromeZip)}`);
console.log(`Edge package:   ${path.relative(root, edgeZip)}`);
