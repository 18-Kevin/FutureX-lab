# Handover

This is the short orientation for a new maintainer or coding agent. The
authoritative, detailed record is [`DEVELOPMENT_STATUS.md`](DEVELOPMENT_STATUS.md).
Read it before changing architecture or milestone scope.

## What the product is

FutureX Lab is a proprietary cybersecurity product with one shared detection
engine used by:

- the Express web platform in `backend/`;
- the Trust Lens Manifest V3 extension in `extension/`;
- the Windows Electron app in `desktop/`.

Every message or link scan returns exactly one verdict: **No significant risk
detected**, **Uncertain** or **High risk**, with evidence, confidence caveat
and protective actions. Deterministic rules and a calibrated model decide the
verdict. An optional language model may only rewrite computed findings.

## Current state

Phase 1 and Milestones 1–6 are on `main`. Continue the next milestones on
`codex/futurex-product` from the latest commit. Read [progress](CODEX_PROGRESS.md)
and [release blockers](RELEASE_BLOCKERS.md) before changing traffic.

Deliverables:

| Deliverable | Location |
| --- | --- |
| Web platform source | `backend/` |
| Shared detection engine | `shared/detection/` |
| Model training and benchmark | `ml/` |
| Chrome/Edge packages | `dist/` after `npm run build:extension` |
| Windows installer | `desktop/release/` after `npm run dist` |
| Benchmark report | `ml/reports/scam-model-benchmark.md` |
| Deployment guide | `DEPLOYMENT.md` |
| Recovery guide | `RECOVERY.md` |
| Licensing and IP audit | `compliance/LICENSING_AUDIT.md` |
| Milestones and blockers | `DEVELOPMENT_STATUS.md` |

## Resume commands

```sh
# Backend
cd backend
npm install
npm test                  # 52 tests: unit, integration, browser, performance, backup
npm start                 # http://localhost:3000

# Extension
npm run build:extension   # writes dist/extension-chrome and dist/extension-edge

# Desktop
cd ../desktop
npm install
npm test                  # 19 tests, including a real Electron UI flow
npm run dist              # NSIS x64 installer
powershell -ExecutionPolicy Bypass -File scripts/verify-installer.ps1
```

Node >= 20.11 is required. The development machine used Node 24.21.0.
Electron 45.6.2, electron-builder 26.18.0 and esbuild 0.28.2 are pinned.

## Architecture boundaries

- `shared/detection/` is dependency-free ESM and must stay browser-safe. No
  Node built-ins, filesystem, network or dynamic imports.
- `backend/` owns accounts, persistence, consent, admin, email, Safe Browsing
  and optional AI explanations.
- `desktop/` bundles the shared engine plus bounded backend authenticity and
  document services. The renderer is sandboxed; filesystem, clipboard and
  network live in the main process behind narrow IPC methods.
- `extension/` bundles the engine at build time. It has no remote code and no
  third-party runtime dependencies.
- Database records are stored as collection records. The JSON driver is for a
  single instance on a persistent disk; PostgreSQL is the durable multi-instance
  option.

## Verified on the development machine

- Backend suite passes, including a real Chromium browser flow.
- Desktop suite passes, including a real Electron window flow.
- The NSIS installer builds, installs silently, launches, uninstalls and
  preserves user data.
- Extension packages build and the bundled engine runs offline.
- The scam-model benchmark reproduces the recorded metrics.
- Dependency licence audit passes.
- `npm audit --omit=dev` is clean for production dependencies.

## Not verified — release blockers

- Real SMTP delivery (no valid Gmail App Password was available).
- Live PostgreSQL connection, migration and restore.
- Live Google Safe Browsing calls (no API key).
- Chrome Web Store and Edge Add-ons publication, signing and review.
- Windows Authenticode signing (installer is unsigned and SmartScreen warns).
- macOS and Linux desktop builds (no host available).
- Legal review of the proprietary licence, terms and privacy copy.
- Trademark clearance and owner sign-off on repository visibility.

Do not describe these as completed. If a task requires a credential, owner
account or legal judgement, stop and record it rather than simulating it.

## Security rules

- Never print, commit or expose `backend/.env`, `FUTURTEX KEYS.txt`, database
  contents, tokens, SMTP passwords, API keys or private keys.
- Do not read other applications' selected text or monitor the clipboard in the
  background. Clipboard checks are explicit.
- Do not send content to a third party without the applicable consent and
  operator configuration.
- Do not let a language model choose or override a verdict.
- Do not claim synthetic-media, watermark or authorship detection without a
  measured capability. Disabled capabilities must remain visible.
- Do not change repository visibility. The owner must approve it; see
  `compliance/PRIVATE_REPOSITORY_CHECKLIST.md`.

## Release gates

Before a public commercial launch:

1. Owner approval of the proprietary terms and visibility decision.
2. Legal review of `LICENSE`, `NOTICE`, Terms, Privacy, cookies and AI
   disclaimer for the deployment jurisdiction.
3. Trademark search and clearance.
4. Configure and verify SMTP, PostgreSQL (if used), Safe Browsing and backups.
5. Acquire an Authenticode certificate and sign the installer.
6. Publish the extension through the operator's Chrome/Edge accounts.
7. Re-run all tests and the benchmark; record results in
   `DEVELOPMENT_STATUS.md`.

The final engineering handover is complete when this file, `DEPLOYMENT.md`,
`RECOVERY.md` and `DEVELOPMENT_STATUS.md` match the shipped code and the
remaining blockers are explicitly owned.
