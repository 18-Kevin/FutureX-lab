# FutureX Lab

FutureX Lab is a production-oriented trust and provenance platform built with **Express, vanilla JavaScript and a small storage adapter**. It reads privacy policies, terms and platform practices; checks website credibility; inspects text, document, image and video provenance; and offers AI-assisted writing refinement.

Accounts are required for every analyzer and AI tool. Public visitors can read the homepage, legal pages and support pages, but analysis results, chat and refinement are authenticated and saved to history.

The deterministic rule engines are the source of truth. AI explains findings, answers questions and refines writing. A missing AI key never breaks the analyzers.

## Feature set

### Trust intelligence
- **Privacy policy analyzer** - data categories, sharing, retention, user rights, tracking, sensitive data, security and contact signals.
- **Terms analyzer** - arbitration, class-action waivers, renewals, refunds, liability, licensing, termination and notice clauses.
- **App / platform analyzer** - permissions, background location, tracking identifiers, third-party sharing, deletion/export controls and security practices.
- **Website credibility analyzer** - HTTPS, security headers, domain age via RDAP, policy links, contact paths, tracker scripts and page structure.

### Provenance and media
- **Text** - stylometric signals (stock phrases, sentence rhythm, lexical diversity, contractions, repeated openings). The score is a synthetic-style signal, never a probability of authorship.
- **Documents** - in-memory extraction for PDF, DOCX, PPTX, TXT, Markdown, HTML, RTF, CSV and JSON, followed by the text provenance engine. Scanned PDFs require selectable text; OCR is not included.
- **Images** - PNG/JPEG/WebP metadata, generator markers, camera/editor signatures, content credentials and stripped-metadata signals.
- **Video** - MP4/MOV/WebM container metadata, AI-platform markers, camera/editor signatures and encoder tags. Frames and audio are not analysed.

### Writing refinement
An AI editor with style, tone, intensity and length controls. It preserves facts and caveats as far as the model allows, warns about suspicious length changes, and can send a revision back to the text analyzer. It is not a detector-evasion promise.

### Accounts, consent and email
- Registration, sign-in, HTTP-only JWT cookie, email verification, password reset and session invalidation.
- Mandatory sign-in for analyzers, chat and refinement, enforced in the frontend and by `authenticateToken` on the API.
- Editable profile and preferences, filterable history, activity feed, JSON export and account deletion.
- First-visit consent banner with **Accept all**, **Reject optional** and **Customize**. Optional analytics and interface preferences stay off until chosen and can be changed from any footer.
- Transactional email for verification, welcome, successful and suspicious sign-in, password change/reset and account deletion. Messages include time, approximate location, device label and security guidance.
- Notification deduplication and rate limits prevent repeated security emails.

### Admin oversight
`/admin` is a protected, role-gated dashboard for aggregate operations:

- Accounts, verification state, growth, analyses by tool, consented page/country/device usage.
- AI provider usage, p95 analysis duration, uptime, memory and email configuration state.
- Feedback inbox with open/closed handling.
- User search, suspend/reactivate and admin-role changes.
- Retention controls and a read-only administrator audit trail.

The admin UI never receives passwords, token secrets, uploaded files or full analysis inputs. Every admin read or mutation is written to the audit collection.

### Browser extension
`extension/` contains a Manifest V3 Chrome/Edge companion:

- Local detection of privacy, terms and cookie links; a quiet, dismissible prompt.
- Website-credibility check and selected-text provenance analysis after explicit confirmation.
- Per-site prompt and selection controls, notification opt-out.
- Bearer-token authentication (`fx_ext_` tokens, stored server-side as SHA-256 hashes).
- No browsing-history collection, no background page reading and no transmission before confirmation.

### Legal and support pages
`/privacy`, `/terms`, `/cookies`, `/ai-disclaimer`, `/data-controls`, `/about` and `/contact` describe the shipped software in plain language. They are drafts for operator and legal review, not legal advice.

## Stack

| Layer | Choice |
|---|---|
| Server | Node.js 20.11+, Express 4 |
| Frontend | Static HTML, CSS and vanilla JavaScript |
| Storage | Atomic JSON store (default) or PostgreSQL JSONB adapter |
| Auth | JWT in an HTTP-only cookie, bcrypt, CSRF double-submit |
| AI | Groq chat completions or local Ollama; deterministic fallback |
| Email | Nodemailer (Gmail App Password or generic SMTP) |
| Extension | Manifest V3 service worker + content scripts |

## Quick start

```bash
cd backend
npm install
cp .env.example .env        # Windows: copy .env.example .env
# edit .env with a JWT secret and optional AI/email credentials
npm start
```

Open <http://localhost:3000>. The JSON database is created automatically on first start.

### Minimal `.env`

```env
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:3000
JWT_SECRET=replace-with-a-long-random-secret
DB_DRIVER=json
AI_PROVIDER=auto
GROQ_API_KEY=
```

If no AI provider is configured, the analyzers still work; chat, AI explanations and refinement return a clear "unavailable" response.

## Environment

See [`backend/.env.example`](backend/.env.example) for the full list.

| Variable | Purpose |
|---|---|
| `PORT`, `FRONTEND_URL`, `NODE_ENV` | Server URL and production cookie/security behaviour |
| `JWT_SECRET` | Signs session tokens; use a long random value in production |
| `DB_DRIVER` | `json` (default) or `postgres`; a `DATABASE_URL` selects PostgreSQL when the driver is unset |
| `DATABASE_PATH` | JSON database path; point at a persistent disk in production |
| `DATABASE_URL` | PostgreSQL connection string |
| `PGSSL`, `PGSSL_REJECT_UNAUTHORIZED`, `PG_POOL_MAX` | PostgreSQL TLS and pool settings |
| `ANALYSIS_RETENTION_DAYS` | Days before analyses are pruned (default 365, minimum 30) |
| `RETENTION_INTERVAL_HOURS` | Retention job interval (default 6) |
| `ADMIN_EMAILS` | Comma-separated administrator addresses |
| `CONTACT_EMAIL` | Contact-form notification inbox; defaults to `EMAIL_USER` |
| `AI_PROVIDER` | `auto`, `groq`, `ollama` or `off` |
| `GROQ_API_KEY`, `GROQ_MODEL` | Free Groq cloud AI |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Local Ollama fallback |
| `EMAIL_SERVICE`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | Transactional email |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Generic SMTP alternative |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS` | Global request limits |

Never commit the real `.env`, `FUTURTEX KEYS.txt` or a populated database.

## Transactional email

The default sender is `futurexlab1@gmail.com`.

1. Enable 2-Step Verification on the Google account.
2. Create a 16-character **App Password** at <https://myaccount.google.com/apppasswords>.
3. Set `EMAIL_SERVICE=gmail`, `EMAIL_USER=futurexlab1@gmail.com` and `EMAIL_PASSWORD=<app password>`.
4. Leave `EMAIL_FROM` as `FutureX Lab <futurexlab1@gmail.com>` or use a verified alias.

A normal Gmail password will be rejected with `535-5.7.8 Username and Password not accepted`. When email is not configured, development responses include verification/reset links; production never returns them. Do not print or commit the App Password.

## PostgreSQL

PostgreSQL support stores every collection in a single `fx_records` table with a JSONB `data` column, plus indexes for user, email and extension-token lookups.

```bash
cd backend
# 1. Back up the JSON database first.
npm run migrate:postgres                                   # dry run
npm run migrate:postgres -- --apply                        # write to DATABASE_URL

# 2. Start against PostgreSQL.
DATABASE_URL=postgres://user:password@host:5432/futurex DB_DRIVER=postgres npm start
```

The migration is idempotent: rows are upserted on `(collection, id)`. The JSON source is never modified. Verify sign-in, history, an analyzer request and account export before switching traffic.

### Backup and rollback

- **JSON**: stop writes or use a snapshot, then copy `database.json` and `database.json.tmp` if present. Restore by replacing the file while the service is stopped.
- **PostgreSQL**: use `pg_dump --format=custom` on a schedule. Test restore into a separate database before relying on it.
- Rollback from PostgreSQL to JSON requires restoring the last JSON snapshot and setting `DB_DRIVER=json`; the migration does not write back to JSON.
- Keep at least two recent encrypted backups outside the application host.

## Deployment

The app is a standard Node service. Render, Railway, Fly.io or a VPS works.

1. Set `NODE_ENV=production`.
2. Set a long random `JWT_SECRET`.
3. Set `FRONTEND_URL` to the public HTTPS origin.
4. Use PostgreSQL (`DB_DRIVER=postgres`, `DATABASE_URL`) **or** mount a persistent disk and point `DATABASE_PATH` at it.
5. Set `ADMIN_EMAILS`, `CONTACT_EMAIL` and the email variables.
6. Add `GROQ_API_KEY` or run Ollama beside the service.
7. Put the service behind HTTPS so `Secure` cookies are sent.
8. Enable provider health checks on `/api/health`.
9. Run the test suite in CI before deploy.

`render.yaml` includes a starter web service, a persistent disk for the JSON driver and placeholders for secrets. Set secret values in the provider dashboard, never in the repository.

### Admin setup

Add the operator's email to `ADMIN_EMAILS`, sign in normally, then open `/admin`. The first admin does not need a database edit. Admins can grant the stored `admin` role to other accounts; the allowlist always remains authoritative.

## Tests

```bash
cd backend
npm test
```

- `tests/analyzers.test.mjs` - deterministic analyzers, confidence bounds and provenance wording.
- `tests/pages.test.mjs` - page integrity, asset versions, CSRF script inclusion, extension manifest and icons.
- `tests/security.test.mjs` - device labels, approximate-location parsing, suspicious-login assessment and token hashing.
- `tests/integration.test.mjs` - live server: CSRF rejection, registration, verification, auth-gated analyzers, history, export, consent, contact, extension Bearer tokens, admin access and account deletion.
- `tests/browser.test.mjs` - Playwright-driven Chrome/Edge flow: consent banner, registration, dashboard, mobile overflow and legal pages. The test skips when no browser is installed.

Individual commands: `npm run test:unit`, `npm run test:integration`, `npm run test:browser`.

### Regenerating static assets

From the repository root:

```bash
node scripts/build-legal-pages.mjs          # privacy, terms, cookies, disclaimer, data controls, about, contact, extension
powershell -File scripts/generate-icons.ps1 # brand PNGs and extension icons
```

The extension itself is loaded unpacked from `extension/` in Chrome or Edge (`chrome://extensions` or `edge://extensions` → Developer mode → Load unpacked).

## API overview

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/analyze/privacy` | Privacy policy URL or text (auth required) |
| `POST` | `/api/analyze/terms` | Terms URL or text (auth required) |
| `POST` | `/api/analyze/platform` | App URL or policy text (auth required) |
| `POST` | `/api/analyze/website` | Website credibility (auth required) |
| `POST` | `/api/analyze/text` | Text provenance (auth required) |
| `POST` | `/api/analyze/document` | Base64 document + provenance (auth required) |
| `POST` | `/api/analyze/image` | Base64 image metadata (auth required) |
| `POST` | `/api/analyze/video` | Base64 video metadata (auth required) |
| `POST` | `/api/analyze/refine` | Writing refinement (auth required) |
| `POST` | `/api/auth/register`, `/login`, `/logout` | Account session |
| `POST` | `/api/auth/verify-email`, `/forgot-password`, `/reset-password` | Recovery flows |
| `GET` | `/api/auth/me` | Current user (or `null`) |
| `GET` | `/api/history`, `/api/history/:id` | Saved analyses |
| `GET` | `/api/dashboard/stats` | Dashboard summary |
| `GET/PATCH/DELETE` | `/api/profile` | Profile, preferences, export and deletion |
| `GET/POST` | `/api/consent` | Cookie and storage choices |
| `POST` | `/api/events` | Consent-gated first-party events |
| `POST` | `/api/feedback`, `/api/contact` | Product feedback and support |
| `GET/POST/DELETE` | `/api/extension/tokens` | Extension token lifecycle |
| `GET/PATCH` | `/api/admin/*` | Admin aggregates and account controls |
| `POST` | `/api/chat` | AI assistant (auth required) |

Cookie-authenticated mutations require the `X-CSRF-Token` header matching the `fx_csrf` cookie. Bearer requests from the extension are exempt.

## Security and privacy notes

- Passwords are hashed with bcrypt; session tokens are signed and invalidated through a per-user token version.
- Cookies are `httpOnly`, `SameSite=Lax` and `Secure` in production. The CSRF cookie is readable by same-origin script by design and contains no personal data.
- URL fetching blocks private/loopback hosts and revalidates redirects to reduce SSRF risk.
- Helmet sets a restrictive Content Security Policy; uploads and JSON bodies are size-limited.
- Rate limits cover auth, password reset, analyses, chat, contact, events and extension tokens.
- Uploaded media and documents are processed in memory; only short previews and computed results are stored.
- Extension tokens are stored as SHA-256 hashes and can be revoked individually.
- The app does not ship advertising trackers or third-party analytics. Optional first-party events require consent.

These are engineering safeguards, not a legal compliance certification. Review the privacy and terms pages with counsel before a commercial launch.

## Limits

| Input | Limit |
|---|---|
| Pasted policy/terms text | 60,000 characters |
| Writing refinement | 12,000 characters |
| Images | 8 MB |
| Documents | 12 MB |
| Video | 18 MB |
| JSON request body | 30 MB |
| Saved analyses per account | 500 |
| Activity entries per account | 200 |
| Analyses retention | 365 days by default (minimum 30) |
| Analytics events retention | 90 days |

## Known limitations

- The legal pages and email copy need review by a qualified lawyer for the deployment jurisdiction.
- Image and video checks read metadata only; they do not perform pixel-level or frame-level forensics.
- Text and document provenance is a style indicator, not proof of authorship.
- PostgreSQL has unit-level coverage but must be verified against the operator's actual database provider.
- Store publication and signing for the browser extension require the operator's developer accounts.
- AI explanations depend on an external provider and can be wrong; deterministic results remain available when AI is off.

## License

No license file is included. Add one before redistributing the code publicly.
