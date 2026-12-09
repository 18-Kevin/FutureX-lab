# FutureX Lab — Development Status

Last updated: 2026-12-09
Branch: `main`
Latest committed milestone: `3464adb` (web experience rebuild); extension work
is committed immediately after this file.

This document is the handover and resume point. Update it at every stable
milestone. Never record credentials, tokens, database contents or `.env`
values here.

---

## 1. Product objective

FutureX Lab is a cybersecurity product for everyday decisions:

1. **Scam and phishing scanning** of messages and links, with exactly three
   outcomes: **No significant risk detected**, **Uncertain**, **High risk**.
2. **Trust analyzers** for privacy policies, terms, platform practices and
   website credibility.
3. **Content authenticity** as bounded provenance assessment for text,
   documents, images and video. It must never claim guaranteed synthetic-media
   or AI-authorship detection.
4. **Trust Lens** browser extension (Chrome/Edge) and a native Windows desktop
   app that reuse the same detection engine.

Out of scope and removed: chat assistant, writing humanizers/refinement,
generic AI chat, duplicate media-mode selectors.

## 2. Resume instructions

```sh
cd backend
npm install
npm test                 # full suite (unit + integration + browser)
npm run build:extension  # bundles the shared engine and writes dist/ packages
npm start                # http://localhost:3000
```

- Node >= 20.11 (tested on Node 24.21.0), npm 11.19.0.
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
| `dist/` | Generated extension packages (git-ignored). |
| `render.yaml` | Render deployment blueprint. |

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

### Milestone 3 — web experience + Trust Lens (current)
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
  accuracy is benchmarked; UI copy must not imply validated accuracy for the
  other languages. Language selection is a hint, not a guarantee.

## 6. Web/API surface

- Pages: `/`, `/dashboard`, `/extension`, `/about`, `/contact`, `/privacy`,
  `/terms`, `/cookies`, `/ai-disclaimer`, `/data-controls`, auth pages.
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
capabilities, auth/CSRF/admin/deletion, page-shell and asset checks, a real
Chromium browser flow (scanner and authenticity workbench), and the built
extension bundle running offline.

Current result: **46 passing, 0 failing** (browser tests require Chrome or
Edge installed).

## 8. Known limitations and blocked items

| Item | Status |
| --- | --- |
| SMTP delivery | Local Gmail credentials rejected (535-5.7.8). Needs a valid App Password; verification links appear in dev responses meanwhile. |
| PostgreSQL | No local `psql`/Docker/PostgreSQL service. Store code exists but is untested against a live server. |
| Safe Browsing | No API key configured; tests force the key empty. |
| Legal copy | Requires qualified legal review before commercial launch. |
| Store publishing | Chrome Web Store / Edge Add-ons accounts and signing are operator tasks. |
| GitHub Pages | Pages build expects `docs/`, which does not exist; the app deploys via Render/Node. |
| Windows desktop app | Not started. Planned Electron build in Milestone 4. |
| Licensing/IP | Not yet implemented; no repository visibility change without owner approval. |
| Video authenticity | Frame/audio analysis disabled; no trusted ffmpeg path in production. |
| C2PA | Structural marker parsing only; signatures are not verified. |
| Language claims | Model benchmark is English SMS only. |

## 9. Remaining roadmap

1. **Milestone 4 — Windows desktop app (Electron)**: native shell, login and
   sync, offline message/link/text checks, clipboard and selected-text capture
   with explicit action, file checks, tray/notifications, `safeStorage`,
   auto-update, installer/uninstaller; macOS/Linux packaging prep.
2. **Milestone 5 — licensing/IP**: dependency/model/dataset/assets audit,
   All Rights Reserved notices, contributor ownership, third-party credits,
   trademark notes, detection-logic protection, private-repo readiness.
3. **Milestone 6 — infrastructure and handover**: health/backup/recovery
   docs, Pages or removal of the Pages workflow, legal-copy update, final
   regression/performance/install tests, benchmark report refresh,
   Codex handover.

## 10. Commit log (Phase 2)

| Commit | Summary |
| --- | --- |
| `00c40ec` | Shared detection engine, calibrated model, benchmarks |
| `c7ac7aa` | API integration and bounded authenticity analysis |
| `3464adb` | Web experience rebuilt around scanning and authenticity |
| (next) | Trust Lens offline engine, packages, store materials |

## 11. Environment

- Node v24.21.0, npm 11.19.0, Python 3.14.6, ffmpeg 9.0.2.
- No Rust, Docker, PostgreSQL client, or ImageMagick.
- Git identity: `18-Kevin <chaudharykevin1877@gmail.com>`.
- Repository: `https://github.com/18-Kevin/FutureX-lab.git`.
