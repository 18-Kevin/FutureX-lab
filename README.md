# FutureX Lab

FutureX Lab is a cybersecurity product for everyday trust decisions. It checks
suspicious messages and links, reviews policies and website credibility, and
assesses content provenance with explicit limits. The same detection engine
runs on the web, in the Trust Lens browser extension, and in the Windows
desktop app.

Every scan returns exactly one of three outcomes:

1. **No significant risk detected**
2. **Uncertain**
3. **High risk**

Each result includes the evidence behind it, protective actions, a confidence
label and a caveat. Deterministic rules and the calibrated model decide the
verdict; an optional language model may only explain computed evidence.

## What is in this repository

| Path | Product |
| --- | --- |
| `backend/` | Express API, accounts, admin, web UI and automated tests |
| `shared/detection/` | Dependency-free detection engine shared by every client |
| `ml/` | Reproducible model training, calibration, benchmarks and reports |
| `extension/` | Trust Lens Manifest V3 extension for Chrome and Edge |
| `desktop/` | Electron desktop app for Windows (macOS/Linux prepared) |
| `dist/` | Generated extension packages (git-ignored) |
| `DEPLOYMENT.md` | Production configuration, storage, backups, release checklist |
| `RECOVERY.md` | Restore, incident and rollback procedures |
| `compliance/` | Licence audit, dependency inventory, CLA and private-repo checklist |
| `DEVELOPMENT_STATUS.md` | Milestone log, limitations and resume instructions |

## Features

### Scam and phishing scanner
- Message analysis: scam-language statistics from a calibrated model, urgency
  and payment pressure, credential requests, sender authentication failures,
  risky links, language and context signals.
- Link analysis: punycode, brand look-alikes, typo-squatting, high-risk domain
  endings, embedded credentials, IP hosts, URL shorteners and pressure
  keywords.
- Optional Google Safe Browsing enrichment only after explicit consent and only
  when an API key is configured. It can escalate risk, never lower a local
  verdict.
- Supported message locales: English, Hindi, German and Arabic. Only the
  English SMS model has a published benchmark; other languages use the shared
  rules and localised evidence without an accuracy claim.

### Trust analyzers
- Privacy policy, terms and platform practices: deterministic clause matching
  with evidence and bounded confidence.
- Website credibility: HTTPS, headers, domain age via RDAP, policy links,
  contact paths, tracker scripts and page structure.

### Content authenticity
- Text and documents: descriptive stylometry with explicit “not authorship”
  wording.
- Images: JPEG quantization tables, PNG pixel statistics, EXIF/PNG text
  metadata and C2PA structural markers. C2PA signatures are **not** verified.
- Video: container and encoder metadata only. Frame and audio analysis are
  reported as disabled.
- No synthetic-media classifier or watermark detector is bundled. Disabled
  capabilities are shown in every response instead of being estimated.

### Accounts and privacy
- Registration, email verification, password reset, HTTP-only JWT cookies,
  CSRF protection, rate limiting and Helmet.
- Consent banner, optional first-party analytics, export and account deletion.
- History for message, link and authenticity results.
- Admin overview with aggregate data only; no passwords, tokens, files or full
  inputs.
- Extension and desktop clients use revocable Bearer app tokens stored as
  SHA-256 hashes on the server.

### Clients
- **Web**: scanner, analyzers, authenticity workbench, dashboard and legal
  pages.
- **Trust Lens** (`extension/`): offline link and selected-text checks with no
  token or network, local policy-link discovery, optional server website checks
  and per-site controls.
- **Desktop** (`desktop/`): native Electron app with offline message, link,
  writing-style and file checks, explicit clipboard capture, tray,
  notifications, encrypted token storage and optional history sync.

## Quick start

```bash
cd backend
npm install
cp .env.example .env        # Windows: copy .env.example .env
# set JWT_SECRET and optional email/AI values
npm start
```

Open <http://localhost:3000>. The JSON database is created automatically.

### Minimal `.env`

```env
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:3000
JWT_SECRET=replace-with-a-long-random-secret
DB_DRIVER=json
```

AI explanations are optional. Without a provider, analyzers and scanners still
work; only the “explain this result” action is unavailable.

## Desktop app

```bash
cd desktop
npm install
npm run dev          # builds the engine, then launches Electron
npm test             # offline engine, security, settings and token tests
npm run dist         # Windows NSIS installer + uninstaller
```

The installer is written to `desktop/release/`. It is unsigned until an
Authenticode certificate is configured, so SmartScreen will warn on first run.
See [`desktop/README.md`](desktop/README.md) for the security model, update feed
and macOS/Linux notes.

## Browser extension

```bash
cd backend
npm install
npm run build:extension
```

This bundles the shared engine and writes:

- `dist/extension-chrome/` and `dist/futurex-trust-lens-chrome-<version>.zip`
- `dist/extension-edge/` and `dist/futurex-trust-lens-edge-<version>.zip`

Load the unpacked directory in `chrome://extensions` or `edge://extensions`
with Developer mode enabled. Store listing copy, permission justifications and
claim boundaries live in [`extension/README.md`](extension/README.md).

## Shared engine and benchmarks

```bash
cd ml
node train.mjs     # re-downloads/verifies the dataset, retrains, writes reports
```

Dataset: UCI SMS Spam Collection (CC BY 4.0), pinned by SHA-256. Model: hashed
unigram/bigram logistic regression with Platt calibration and a
validation-selected threshold.

Held-out results, English SMS only:

| Metric | Value |
| --- | --- |
| Precision | 99.07% |
| Recall | 93.81% |
| F1 | 96.36% |
| False positives | 1 / 725 |
| False negatives | 7 / 113 |
| Brier score | 0.0094 |
| Expected calibration error | 0.67 pp |

Full-engine held-out results: risky (uncertain + high) precision 88.98%,
recall 92.92%; high-only precision 100%, recall 85.84%. See
[`ml/reports/scam-model-benchmark.md`](ml/reports/scam-model-benchmark.md) for
method, confusion matrices and limitations. These numbers do not establish
accuracy for phishing email, other languages or website credibility.

## Tests

```bash
cd backend
npm test
```

- `tests/detection.test.mjs` — EN/HI/DE/AR fixtures, phishing links, sender
  spoofing, prompt injection, bounds, caveats and benchmark floor.
- `tests/analyzers.test.mjs` — policy analyzers and bounded authenticity.
- `tests/integration.test.mjs` — live server: health, CSRF, auth, detection
  persistence, consent, history, extension tokens, admin and deletion.
- `tests/browser.test.mjs` — Chromium/Edge flow for registration, dashboard,
  scanner and the authenticity workbench.
- `tests/extension.test.mjs` — manifest hygiene, CSP and the bundled engine
  running offline.
- `tests/performance.test.mjs` — repeated message and link scans stay
  interactive.
- `tests/backup.test.mjs` — JSON backup validates and copies the store, and
  refuses corrupt input.
- `tests/pages.test.mjs`, `tests/security.test.mjs` — page/asset integrity and
  security helpers.

Desktop tests run separately from `desktop/`: `npm test`.

## Environment

See [`backend/.env.example`](backend/.env.example). Important values:

| Variable | Purpose |
| --- | --- |
| `PORT`, `FRONTEND_URL`, `NODE_ENV` | Server URL and production cookie/security behaviour |
| `JWT_SECRET` | Signs session tokens; use a long random value |
| `DB_DRIVER` | `json` (default) or `postgres` |
| `DATABASE_PATH` | JSON database path; use a persistent disk in production |
| `DATABASE_URL` | PostgreSQL connection string |
| `ANALYSIS_RETENTION_DAYS` | Analysis retention (default 365, minimum 30) |
| `ADMIN_EMAILS` | Administrator addresses |
| `GOOGLE_SAFE_BROWSING_KEY` | Enables consent-gated Safe Browsing lookups |
| `GROQ_API_KEY` / `OLLAMA_URL` | Optional AI explanations |
| `EMAIL_*`, `SMTP_*` | Transactional email |

Never commit `.env`, `FUTURTEX KEYS.txt` or a populated database.

## API overview

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/analyze/message` | Message scam scan (auth) |
| `POST` | `/api/analyze/link` | Link scan (auth) |
| `POST` | `/api/analyze/privacy`, `/terms`, `/platform`, `/website` | Trust analyzers (auth) |
| `POST` | `/api/analyze/text`, `/document`, `/image`, `/video` | Authenticity assessment (auth) |
| `POST` | `/api/auth/register`, `/login`, `/logout` | Account session |
| `GET` | `/api/auth/me` | Current user |
| `GET` | `/api/history`, `/api/history/:id` | Saved analyses |
| `GET` | `/api/dashboard/stats` | Dashboard summary |
| `GET/PATCH/DELETE` | `/api/profile` | Profile, export and deletion |
| `GET/POST` | `/api/consent`, `/api/events` | Consent choices and events |
| `POST` | `/api/feedback`, `/api/contact` | Feedback and support |
| `GET/POST/DELETE` | `/api/extension/tokens` | App token lifecycle (web and desktop) |
| `GET/PATCH` | `/api/admin/*` | Admin aggregates and controls |

Cookie-authenticated mutations require `X-CSRF-Token`; Bearer requests are
exempt. `GET /api/csrf` seeds the token.

## Deployment and recovery

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the full checklist and
[`RECOVERY.md`](RECOVERY.md) for restore and incident procedures.

The app is a standard Node service. Render, Railway, Fly.io or a VPS works.

1. Set `NODE_ENV=production` and a long random `JWT_SECRET`.
2. Set `FRONTEND_URL` to the public HTTPS origin.
3. Use PostgreSQL or mount a persistent disk for the JSON store.
4. Configure email, `ADMIN_EMAILS` and `CONTACT_EMAIL`.
5. Put the service behind HTTPS.
6. Enable provider health checks on `/api/health`. It returns `200` when the
   storage check passes and `503` when it fails.
7. Back up the JSON store with `cd backend && npm run backup:json`, or use
   managed PostgreSQL snapshots.
8. Run tests before deploy.

`render.yaml` contains a starter service, a disk for the JSON driver and
secret placeholders. Set values in the provider dashboard.

## Security and privacy notes

- Passwords use bcrypt; sessions are signed and invalidated by token version.
- Cookies are `httpOnly`, `SameSite=Lax` and `Secure` in production.
- URL fetching blocks private/loopback hosts and revalidates redirects.
- Uploads and JSON bodies are size-limited; files are processed in memory.
- Extension/desktop tokens are hashed at rest and individually revocable.
- No advertising trackers or third-party analytics.
- The desktop and extension do not monitor browsing, keystrokes, screen or
  private conversations. Clipboard and file access require an explicit action.

These are engineering safeguards, not a legal compliance certification. Legal
pages need qualified review before a commercial launch.

## Known limitations

- The model benchmark is English SMS only.
- Image/video checks are metadata and structural checks, not synthetic-media
  detection; C2PA signatures are not verified.
- PostgreSQL has code-level coverage but has not been tested against a live
  server on this machine.
- SMTP delivery is unverified until a valid App Password is configured.
- The Windows installer is unsigned and browser-store publication requires
  operator accounts.
- The proprietary licence and legal copy are drafted but need qualified legal
  review; trademarks are unregistered.

## Licence

Copyright (c) 2026 FutureX Lab. All rights reserved. FutureX Lab is proprietary
software; no open-source licence is granted.

- [`LICENSE`](LICENSE) — proprietary licence terms
- [`NOTICE`](NOTICE) — copyright, dataset attribution and brand notice
- [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) — dependencies, fonts and services
- [`TRADEMARKS.md`](TRADEMARKS.md) — name and logo policy
- [`/licenses`](backend/public/licenses.html) — public credits page served by the web app
- [`compliance/LICENSING_AUDIT.md`](compliance/LICENSING_AUDIT.md) — audit, risks and open items
- [`compliance/PRIVATE_REPOSITORY_CHECKLIST.md`](compliance/PRIVATE_REPOSITORY_CHECKLIST.md) — private-visibility preparation

The licence and legal pages still require qualified legal review before a
commercial launch. Repository visibility is unchanged.
