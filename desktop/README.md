# FutureX Lab — Windows desktop app

Native Electron app that runs the shared FutureX detection engine on the
computer. It is not a wrapped website: the renderer is local HTML/CSS/JS, the
main process owns the engine, files, clipboard, network and notifications.

## What it does

- Scam checks for pasted messages, including urgency, payment, credential,
  sender-authentication and link evidence.
- Link checks for look-alike domains, punycode, risky endings and pressure
  keywords.
- Writing-style (stylometry) checks that stay descriptive and never claim
  authorship or an AI-generated probability.
- File checks for images, video containers and documents (PDF, DOCX, PPTX,
  TXT, Markdown, HTML, RTF, CSV, JSON). Files are read in memory only.
- Explicit clipboard check via the button, tray item or `Ctrl+Shift+F`.
- Tray app with notifications; closing the window keeps checks available.
- Optional account sync through a FutureX app token, with history in the app.
- Installer and uninstaller built by electron-builder (NSIS).

## What it never does

- No background monitoring, keylogging, screen capture or clipboard polling.
- No selected-text reading from other applications. Copy text, then choose
  **Check clipboard** (or `Ctrl+Shift+F`).
- No upload unless the user presses **Check and save** / **Analyse and save**.
- No synthetic-media, watermark or authorship verdicts. Disabled capabilities
  are listed in the result.

## Architecture

```
desktop/
  src/main.mjs        Electron main process, IPC, tray, clipboard, sync
  src/preload.cjs     Narrow contextBridge API (no ipcRenderer exposure)
  src/analysis.mjs    Offline wrappers around the bundled shared engine
  src/store.mjs       Settings + safeStorage token persistence
  src/sync.mjs        HTTPS Bearer client (explicit save/load only)
  renderer/           Sandboxed UI (CSP: connect-src 'none')
  scripts/            Builds build/engine.mjs from shared/ and backend/
  tests/              Engine, security, settings and token-storage tests
  assets/             App and tray icons
```

The engine bundle contains `shared/detection/` plus the bounded authenticity
and document-extraction services from `backend/`. It is generated, not edited:

```sh
npm run build:engine
```

## Develop

```sh
cd desktop
npm install
npm run dev        # downloads Electron on first run
npm test           # builds the engine, then runs desktop tests
```

The API address defaults to `http://localhost:3000`. Create an app token on the
website (`/extension`, signed in) to test sync. Remote API addresses must use
HTTPS.

## Build the Windows installer

```sh
cd desktop
npm run dist
```

Outputs:

- `release/FutureX-Lab-Setup-<version>-x64.exe` — NSIS installer with an
  uninstaller entry in Windows Settings.
- `release/win-unpacked/` — portable unpacked build for inspection.

`npm run pack` produces only the unpacked directory.

Verify the installer without leaving it installed:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-installer.ps1
```

The script silently installs to a temporary directory, checks the executable,
uninstaller and licence resources, uninstalls, and confirms that a user-data
marker survives.

The installer is **unsigned** until an Authenticode certificate is configured.
Windows SmartScreen will warn on first run. Do not describe the build as signed
without a verified signature.

### Code signing

Set `CSC_LINK` and `CSC_KEY_PASSWORD` (or the electron-builder equivalent
environment variables) in the build environment. Never commit certificates.

## Updates

`src/main.mjs` checks `FUTUREX_UPDATE_FEED` only in an installed build. The feed
must be an HTTPS generic provider serving electron-builder metadata and signed
artifacts. Without the variable, the app reports that no feed is configured and
the user must install a newer build manually.

Update downloads are not automatic: the app reports that a version is
available, and the operator's release channel is responsible for delivering a
signed installer.

## macOS and Linux

`npm run dist:mac` and `npm run dist:linux` are configured but untested on this
machine (no macOS/Linux host). Before shipping:

- Replace `assets/icon.png` with a 1024×1024 brand master for macOS.
- Sign and notarize the macOS app.
- Validate tray behaviour on the target desktop environment.
- Verify `safeStorage` works; if OS encryption is unavailable the app keeps the
  token in memory for the session and says so in Settings.

## Privacy and security model

- Renderer: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
  strict CSP, no remote scripts, no network from the page.
- Preload exposes only named async methods.
- File access uses a dialog in the main process; the renderer receives a
  one-time token, never an arbitrary path.
- Clipboard is read only inside the explicit check handler.
- Tokens are encrypted with Electron `safeStorage` (DPAPI on Windows). If
  encryption is unavailable, they are memory-only.
- Every external URL is validated as http(s) before `shell.openExternal`.
- Permissions (camera, microphone, notifications from pages, etc.) are denied.

## Known limitations

- Windows installer is unsigned; SmartScreen reputation must be earned.
- No automatic update download until a signed feed and signing keys exist.
- Image/video results are metadata and structural checks, not synthetic-media
  detection. C2PA signatures are not verified.
- The English scam model is the only benchmarked language. Other languages use
  the shared rules and localised evidence without an accuracy claim.
- Selected text must be copied first; the app does not read other apps.

## Licence

Copyright (c) 2026 FutureX Lab. All rights reserved. The app is proprietary and
declares `UNLICENSED` in `package.json`. The installer places these documents
next to the app in `resources/`:

- `resources/LICENSE.txt`
- `resources/NOTICE.txt`
- `resources/THIRD_PARTY_NOTICES.md`

Electron's own `LICENSE.electron.txt` and `LICENSES.chromium.html` are included
at the install root and must not be removed. Full project documents:
[`LICENSE`](../LICENSE), [`NOTICE`](../NOTICE),
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md),
[`TRADEMARKS.md`](../TRADEMARKS.md) and
[`compliance/LICENSING_AUDIT.md`](../compliance/LICENSING_AUDIT.md).

### Release signatures

Use an HTTPS-only `FUTUREX_UPDATE_FEED` address for installed builds. The app
checks metadata on request and leaves downloads and installation under user
control. Before publishing a Windows installer, run the signature preflight on
the exact file from the release build and publish the matching SHA-256.

```powershell
./scripts/check-windows-signature.ps1 -Installer ./release/FutureX-Lab-Setup-1.0.0-x64.exe -SignerThumbprint <approved-thumbprint>
```

CI builds unsigned candidates for Windows, macOS and Linux. Windows signing,
Apple notarization and release publication require the owner's credentials.
