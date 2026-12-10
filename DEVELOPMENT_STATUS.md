# FutureX Lab — Development Status

Last updated: 2026-12-10
Branch: `codex/futurex-product`
Latest milestone: product, Trust Engine and release verification.

This document is the handover and resume point. Update it at every stable
milestone. Never record credentials, tokens, database contents or `.env`
values here.

---

## 1. Product objective

FutureX Lab is a cybersecurity product for everyday decisions:

1. **Scam and phishing scanning** of messages and links, with exactly three
   outcomes: **No significant risk detected**, **Uncertain**, **High risk**.
2. **Trust analyzers** for privacy policies, terms and website credibility. The legacy platform API and history remain available.
3. **Content authenticity** as bounded provenance assessment for text,
   documents, images and video. It must never claim guaranteed synthetic-media
   or AI-authorship detection.
4. **Trust Lens** browser extension (Chrome/Edge) and a native Windows desktop
   app that reuse the same detection engine.

X Lab AI offers security guidance and saved report explanations through a signed-in, consent-aware workflow. Writing humanizers, generic chat, redundant news and alternate media-mode selectors are outside the product.

## 2. Resume instructions

```sh
cd backend
npm install
npm test                 # full suite (unit + integration + browser)
npm run build:extension  # bundles the shared engine and writes dist/ packages
npm start                # http://localhost:3000
```

Desktop, from a second terminal:

```sh
cd desktop
npm install
npm test                 # builds the engine, runs offline/security/sync/UI tests
npm run dev              # Electron shell; first run uses the installed binary
npm run dist             # NSIS x64 installer -> desktop/release/
```

- Node >= 20.11 (tested on Node 24.21.0), npm 11.19.0.
- Electron 45.6.2, electron-builder 26.18.0, esbuild 0.28.2.
- No database server is required: the default store is `backend/database.json`.
  PostgreSQL is optional and selected by `DATABASE_URL`.
- Tests create isolated temp databases; they never touch local user data.
- `backend/.env` and `FUTURTEX KEYS.txt` are local secrets, git-ignored. Do not
  print or commit them.
- On Windows, use Node or the editor tools for UTF-8 files. PowerShell
  `Get-Content`/`Set-Content` corrupted a page once.

## 3. Repository map

| Path | Role |
| --- | --- |
| `shared/detection/` | Dependency-free ESM detection engine (browser-safe). |
| `ml/` | Reproducible training, calibration, benchmark artifacts. |
| `backend/` | Express API, auth, storage, admin, web UI, tests. |
| `extension/` | Trust Lens MV3 source, build entry, store materials. |
| `backend/scripts/build-extension.mjs` | esbuild bundle + Chrome/Edge zips. |
| `desktop/` | Native Electron app, engine bundle, installer, desktop tests. |
| `compliance/` | Licensing audit, dependency inventory, CLA template, private-repo checklist (kept out of `docs/` so the Pages setting does not publish them). |
| `dist/` | Generated extension packages (git-ignored). |
| `render.yaml` | Render deployment blueprint. |
| `DEPLOYMENT.md` | Production configuration, storage, backups, release checklist. |
| `RECOVERY.md` | Restore, incident and rollback procedures. |
| `HANDOVER.md` | Short maintainer/agent orientation and release gates. |

## 4. Milestones

### Phase 1 — production web platform (complete)
- Express server with JWT HTTP-only cookies, CSRF protection, rate limiting,
  Helmet, account verification, password reset, retention job, admin routes.
- JSON store by default; optional PostgreSQL store with migration script.
- Policy/terms/platform/website analyzers, consent, telemetry gating,
  feedback, contact, data controls, deletion.
- Extension Bearer tokens (`fx_ext_…`, stored hashed).
- 29 tests at Phase 1 close; `npm audit --omit=dev` clean.

### Milestone 1 — shared detection engine (`00c40ec`)
- `shared/detection/` modules: features, language, lexicons, text rules,
  sender authentication, URL analysis, stylometry, ML model wrapper, i18n.
- Hashed unigram/bigram logistic regression, Platt calibration, threshold
  selected on validation; sparse weights in `ml/model/`.
- UCI SMS Spam Collection (CC BY 4.0), pinned SHA-256, one evidence source.
- Held-out model benchmark: precision 99.07%, recall 93.81%, F1 96.36%,
  FP 1/725, FN 7/113, Brier 0.0094, ECE 0.67 pp, threshold 0.42.
- Full-engine held-out: risky precision 88.98%, recall 92.92%; high-only
  precision 100%, recall 85.84%.
- 11 engine tests (EN/HI/DE/AR, phishing, sender spoofing, prompt injection,
  bounds, caveats, benchmark floor).

### Milestone 2 — API + authenticity (`c7ac7aa`)
- `POST /api/analyze/message` and `POST /api/analyze/link` persist
  `message`/`link` history with evidence-first results.
- Consent-gated Google Safe Browsing enrichment (can escalate, never lower a
  local verdict).
- `backend/services/authenticity.mjs` replaces the legacy media scorer:
  stylometry text signals, EXIF/PNG text/C2PA structural markers, JPEG
  quantization tables, PNG pixel residuals, video container metadata.
  Unavailable capabilities are reported as disabled, not estimated.
- `/api/analyze/text|image|video|document` use `type: 'authenticity'` with
  `kind`; legacy media records remain readable.

### Milestone 3 — web experience + Trust Lens (`4c98634`)
- Homepage rebuilt around `#scanner` (message/link, consent, demos, evidence,
  actions) and `#authenticity` (text + file). Chat and writing-refinement
  markup, routes, prompts and CSS removed.
- Dashboard history covers `message`, `link`, `authenticity` and legacy policy
  types; stats no longer depend on chat counts.
- Trust Lens runs the shared engine offline for current-link and selected-text
  checks, with no token and no network. Server checks are explicit and
  separate. Per-site selection control is enforced in the service worker.
- `npm run build:extension` bundles the engine (esbuild) and produces
  `dist/extension-chrome`, `dist/extension-edge` and versioned zips.
- Store materials in `extension/README.md`.
- Full backend suite: **46/46 passing**, including a bundled-engine offline
  regression test.

### Milestone 4 — Windows desktop app (`4329b60`)
- Native Electron 45 app. The renderer is local HTML/CSS/JS with
  `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, no remote
  scripts and `connect-src 'none'`. A narrow preload bridge exposes named
  methods only; there is no `ipcRenderer` or Node access in the page.
- Detection runs in the main process through an esbuild bundle of
  `shared/detection/` plus bounded authenticity and document extraction. It
  works with no network and no account.
- Message, link, writing-style and file checks; explicit clipboard check via
  button, tray item or `Ctrl+Shift+F` (no polling); tray/notifications;
  single-instance window; permissions denied.
- Optional account sync uses an `fx_ext_…` Bearer token, HTTPS-only for remote
  hosts, encrypted with Electron `safeStorage` (DPAPI on Windows) and
  memory-only when OS encryption is unavailable. Save and history actions are
  explicit; local verdicts are not replaced by server responses.
- NSIS x64 installer and uninstaller (`desktop/release/`), selectable install
  directory, per-user install, user data preserved on uninstall. Build
  verified on Windows: silent install, packaged launch, uninstall. The
  installer is unsigned and SmartScreen will warn.
- Desktop tests: **18/18 passing** (engine contract, file bounds, CSP and
  sandbox, clipboard/file consent, settings, encrypted token storage, sync
  client, packaging config, and a real packaged/UI flow). `npm audit
  --omit=dev` clean; the remaining audit warnings are dev-only build tools.
- macOS/Linux packaging config and notes exist but are untested on this host.
  Update checks require an installed build and `FUTUREX_UPDATE_FEED`; without
  it, the app reports that no feed is configured.

### Milestone 5 — licensing and IP readiness (`e696ae8`)
- Added proprietary [`LICENSE`](LICENSE), [`NOTICE`](NOTICE),
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md),
  [`TRADEMARKS.md`](TRADEMARKS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md).
  `backend/package.json` now declares `UNLICENSED`; `desktop/package.json`
  already did.
- `node scripts/license-audit.mjs` generates
  [`compliance/THIRD_PARTY_INVENTORY.md`](compliance/THIRD_PARTY_INVENTORY.md). Result:
  **PASS** for 106 backend and 16 desktop production packages
  (MIT/ISC/BSD/Apache-2.0/MIT-0/Python-2.0/BlueOak-1.0.0). No copyleft runtime
  dependency found.
- UCI SMS Spam Collection attribution (CC BY 4.0), modification notes and
  benchmark boundaries recorded in `NOTICE` and `THIRD_PARTY_NOTICES.md`.
- Unused Unsplash-style stock photographs removed from
  `backend/public/assets/`; brand icons remain project-generated.
- Extension source headers and package `NOTICE.txt` added; the Chrome/Edge
  build includes it. Desktop installers place `LICENSE.txt`, `NOTICE.txt` and
  `THIRD_PARTY_NOTICES.md` in `resources/`; Electron/Chromium notices remain at
  the install root.
- [`compliance/LICENSING_AUDIT.md`](compliance/LICENSING_AUDIT.md) records risks and
  sign-off gates. [`compliance/PRIVATE_REPOSITORY_CHECKLIST.md`](compliance/PRIVATE_REPOSITORY_CHECKLIST.md)
  prepares a visibility change; **repository visibility is unchanged**.
- [`compliance/CONTRIBUTOR-LICENSE-AGREEMENT.md`](compliance/CONTRIBUTOR-LICENSE-AGREEMENT.md)
  is a template pending legal review. No contribution is accepted without a
  signed agreement.
- Added a public `/licenses` page with the proprietary notice, dependency
  credits, CC BY 4.0 dataset attribution, font licences, optional-service
  terms and trademark statement; footer links were added across the site.
- Desktop package test extended to verify the shipped licence documents.
  Desktop suite: **19/19 passing**.

### Milestone 6 — infrastructure, recovery and handover (`1c8f911`)
- `/api/health` now verifies storage on each request through the active
  adapter, reports `checks.storage` (`ok`, `driver`, `latencyMs`) and returns
  `503` with `status: "degraded"` when the check fails. The integration test
  asserts a healthy storage check.
- `render.yaml` is now a genuinely free-tier blueprint: PostgreSQL for durable
  storage (free `DATABASE_URL` supplied in the dashboard) and no persistent
  disk, because Render free web services have no disk. The JSON driver remains
  documented for single-instance/self-hosted use.
- Added `backend/scripts/backup-json.mjs` (`npm run backup:json`): parses the
  source before and after copying, requires `users`/`analyses`, writes a
  timestamped copy and prints a SHA-256. `tests/backup.test.mjs` covers success
  and refusal of corrupt input.
- Added `tests/performance.test.mjs`: repeated message/link scans must stay
  interactive (120 message and 150 link scans, p95 under 250 ms; observed
  total 66 ms and 9 ms).
- Added [`DEPLOYMENT.md`](DEPLOYMENT.md), [`RECOVERY.md`](RECOVERY.md) and
  [`HANDOVER.md`](HANDOVER.md): configuration, storage and backup rules,
  restore and incident procedures, release gates and resume commands.
  `tests/deployment.test.mjs` guards the free-tier blueprint and key recovery
  content.
- Added `desktop/scripts/verify-installer.ps1`: silently installs to a
  temporary directory, checks the executable, uninstaller and licence
  resources, uninstalls, and confirms a user-data marker survives. Verified
  successfully on the development machine.
- Regenerated legal pages with effective date **10 December 2026**. Removed
  stale chat/humanizer/refinement claims, documented the desktop app scope,
  clarified consent-gated AI explanations and restated that the model never
  selects the verdict.
- Updated `.env.example` with the optional Safe Browsing key, README with
  deployment/recovery links, and desktop README with the installer check.
- Final regression: backend **52/52 passing**, desktop **19/19 passing**,
  extension packages rebuilt, installer verified, licence audit passing.

### Milestone 7 — account reliability

- Matched browser CSRF tokens with the issued cookie and stopped caching auth responses.
- Serialized PostgreSQL registration for each normalized email and checked duplicates inside the JSON adapter.
- Consumed verification and reset tokens with their account updates. A finished reset invalidates old sessions.
- Refused to overwrite invalid JSON on startup and kept writes atomic.
- Bounded SMTP waits, checked the transport result, and kept production recovery responses generic.
- The existing Vercel URL returned 404 for the new same-origin auth endpoint. The Render API responded and reported JSON storage. Preserve a verified database snapshot before production changes.

### Milestones 8–10 — product, research and release preparation

- Added five introductory slides, a tools directory, six authenticated workspaces, dedicated account pages and X Lab AI. Modernized the shared identities and icons.
- FTE 2.1 reports insufficient evidence and avoids applying the English model to unsupported scripts. Grouped English SMS and independent Arabic benchmarks are recorded in DETECTION_BENCHMARK.md. The production fusion weights are unchanged.
- Tested transactional migration, repeat imports and encrypted backup restore against PostgreSQL 16. Tested an isolated HTTPS release configuration over that restored data.
- Added root-level Render build commands, GitHub Actions verification, explicit Pages documentation publishing, Linux desktop packaging checks and Windows signature preflight. Chrome and Edge packages share the same local engine and use HTTPS for remote connections.

## 5. Detection engine contract

- `detectMessage(text, { locale })` and `detectLink(url, { locale })`.
- Verdicts: `low`, `uncertain`, `high` → labels “No significant risk
  detected”, “Uncertain”, “High risk”.
- Every result carries evidence (`id`, `title`, `detail`, `severity`,
  `weight`), protective actions, confidence, caveat and `meta.engineVersion`.
- Risk aggregation uses deterministic caps and diminishing returns; the ML
  model is one weighted source, never the sole verdict authority.
- LLMs may only summarize computed evidence; they cannot override verdicts.
- The engine must stay free of Node built-ins and network calls. Binary
  decoding and network enrichment belong to backend/desktop wrappers.
- Supported locales: English, Hindi, German, Arabic. Only English scam-model
  classification is benchmarked on the grouped historical corpus. Arabic SMS validation showed weak spam detection. German and Hindi have smoke tests and require independent corpora.

## 6. Web/API surface

- Pages: `/`, `/dashboard`, `/extension`, `/about`, `/licenses`, `/contact`,
  `/privacy`, `/terms`, `/cookies`, `/ai-disclaimer`, `/data-controls`, auth
  pages. Workspace URLs start with `/tools/` and require a session.
- Assistant: `POST /api/assistant` explains owned reports or serves consent-bound general guidance.
- Analysis: `POST /api/analyze/message`, `/link`, `/text`, `/image`, `/video`,
  `/document`, `/privacy`, `/terms`, `/platform`, `/website`.
- History: `GET /api/history?type=message|link|authenticity|privacy|terms|
  platform|website|refine` (legacy types still filterable).
- Auth: register/login/verify/reset/me; extension tokens create/revoke.
- CSRF: `GET /api/csrf`, send `X-CSRF-Token` on same-origin non-GET requests.
  Bearer requests are exempt.
- Safe Browsing only runs when the request includes
  `consent.linkReputation === true` and a key is configured.

## 7. Tests and verification

```sh
cd backend
npm test
```

Coverage includes: engine fixtures (EN/HI/DE/AR), sender spoofing, punycode
and look-alike links, prompt-injection handling, input bounds, stylometry
caveats, benchmark floor, API persistence and consent, authenticity
capabilities, auth/CSRF/admin/deletion, storage health, page-shell and asset
checks, a real Chromium browser flow (scanner and authenticity workbench), the
built extension bundle running offline, repeated-scan performance, JSON backup
validation, and the deployment blueprint.

Current result: **52 passing, 0 failing** (browser tests require Chrome or
Edge installed).

Desktop tests run from `desktop/`:

```sh
cd desktop
npm test
```

Current result: **19 passing, 0 failing**. Includes a 7–20 second Electron UI
test that launches the real app. The packaged installer is verified with
`scripts/verify-installer.ps1`: silent install, packaged files and licence
resources, uninstall, and preservation of user data.

Licence inventory:

```sh
node scripts/license-audit.mjs   # writes compliance/THIRD_PARTY_INVENTORY.md
```

Backend and desktop suites are separate because the desktop build bundles the
shared engine and backend authenticity services with esbuild.

## 8. Known limitations and blocked items

| Item | Status |
| --- | --- |
| SMTP delivery | Local Gmail credentials rejected (535-5.7.8). Needs a valid App Password; verification links appear in dev responses meanwhile. |
| PostgreSQL | Tested on isolated PostgreSQL 16, including encrypted backup restore. Production data location, connectivity and backup schedule are unverified. |
| Safe Browsing | No API key configured; tests force the key empty. |
| Legal copy | Requires qualified legal review before commercial launch. |
| Store publishing | Chrome Web Store / Edge Add-ons accounts and signing are operator tasks. |
| GitHub Pages | Existing documentation returns HTTP 200. Static publishing source and manual workflow were added. Publish only after GitHub write access is restored. |
| Windows installer | Built and verified locally but unsigned; SmartScreen warns until an Authenticode certificate is configured. |
| Desktop updates | No signed update feed configured; the app can only report that a newer installer must be installed manually. |
| macOS/Linux app | Linux X64 unpacked packaging produced a binary and Linux Electron UI passed. Complete AppImage verification and macOS packaging/signing remain open. |
| Licensing/IP | Engineering audit complete: proprietary licence, notices, inventory and private-repo checklist added. Legal review, trademark clearance and owner sign-off pending. Repository visibility unchanged. |
| Video authenticity | Frame/audio analysis disabled; no trusted ffmpeg path in production. |
| C2PA | Structural marker parsing only; signatures are not verified. |
| Language claims | Grouped English SMS benchmark and independent Arabic spam benchmark. Hindi and German lack independent benchmarks, and Arabic spam detection is below release quality. |

## 9. Remaining roadmap

See RELEASE_BLOCKERS.md for GitHub access, production cutover, live email and Safe Browsing, platform signing and publication, legal review and multilingual evaluation.

## 10. Commit log (Phase 2)

| Commit | Summary |
| --- | --- |
| `00c40ec` | Shared detection engine, calibrated model, benchmarks |
| `c7ac7aa` | API integration and bounded authenticity analysis |
| `3464adb` | Web experience rebuilt around scanning and authenticity |
| `4c98634` | Trust Lens offline engine, packages, store materials |
| `4329b60` | Native Windows desktop app, installer, desktop tests |
| `e696ae8` | Proprietary licence, third-party inventory, IP audit |
| `1c8f911` | Health checks, backup tool, performance tests, deployment/recovery/handover docs |

## 11. Environment

- Node v24.21.0, npm 11.19.0, Python 3.14.6, ffmpeg 9.0.2.
- No Rust, Docker, PostgreSQL client, or ImageMagick.
- Git identity: `18-Kevin <chaudharykevin1877@gmail.com>`.
- Repository: `https://github.com/18-Kevin/FutureX-lab.git`.
