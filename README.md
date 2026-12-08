# FutureX Lab

FutureX Lab is a working digital-trust platform built with **Express, vanilla JavaScript and a small JSON database**. It analyses privacy policies, terms, platform practices and website credibility; inspects text, document, image and video provenance; offers an AI-assisted writing editor; and gives signed-in users a profile, saved history and account controls.

The deterministic rule engines are the source of truth. AI is used only to explain findings, answer questions and refine writing, so a missing API key never breaks the analyzers.

## Features

### Trust intelligence
- **Privacy policy analyzer** — data categories, sharing, retention, user rights, tracking, sensitive data, security and contact signals.
- **Terms analyzer** — arbitration, class-action waivers, renewals, refunds, liability, licensing, termination and notice clauses.
- **App / platform analyzer** — permissions, background location, tracking identifiers, third-party sharing, deletion/export controls and security practices.
- **Website credibility analyzer** — HTTPS, security headers, domain age via RDAP, policy links, contact paths, tracker scripts and page structure.

### Provenance and media
- **Text** — stylometric signals (stock phrases, sentence rhythm, lexical diversity, contractions, repeated openings).
- **Documents** — in-memory extraction for PDF, DOCX, PPTX, TXT, Markdown, HTML, RTF, CSV and JSON, followed by the text provenance engine. Scanned PDFs require selectable text; this deployment does not run OCR.
- **Images** — PNG/JPEG/WebP metadata, generator markers, camera/editor signatures, content credentials and stripped-metadata signals.
- **Video** — MP4/MOV/WebM container metadata, AI-platform markers, camera/editor signatures and encoder tags.

### Writing refinement
An AI editor with style, tone, editing-intensity and length controls. It preserves facts and caveats as far as the model allows, flags suspicious length changes, and lets you send the revision straight back to the text analyzer. It is explicitly **not** a detector-evasion promise.

### Accounts and history
- Registration, sign-in, HTTP-only JWT cookie, email verification, password reset and session invalidation.
- Editable profile (bio, role, company, location, website, timezone, avatar colour) and preferences.
- Dashboard with statistics, filterable analysis history, detail dialog, activity feed, password change, JSON data export and account deletion.
- Saved analysis records include scores, signals, summaries, short previews and timestamps. Uploaded files are never persisted.

### AI that can be free
- **Groq** free-tier API (`GROQ_API_KEY`) as the cloud option.
- **Ollama** local fallback (`AI_PROVIDER=ollama`) for fully local inference.
- Deterministic analyzers work with AI disabled.

## Stack

| Layer | Choice |
|---|---|
| Server | Node.js 20+, Express 4 |
| Frontend | Static HTML, CSS and vanilla JavaScript |
| Database | Atomic-write JSON store (`backend/database.json`) |
| Auth | JWT in an HTTP-only cookie + bcrypt password hashes |
| AI | Groq chat completions or local Ollama |
| Email | Nodemailer (Gmail service or generic SMTP) |

## Quick start

```bash
cd backend
npm install
cp .env.example .env        # Windows: copy .env.example .env
# edit .env with your JWT secret and optional AI/email credentials
npm start
```

Open <http://localhost:3000>. The JSON database is created automatically on first start.

### Minimal `.env`

```env
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:3000
JWT_SECRET=replace-with-a-long-random-secret
AI_PROVIDER=auto
GROQ_API_KEY=
```

If no AI provider is configured, the analyzers still work; chat, AI explanations and writing refinement return a clear “unavailable” message.

## Environment

See [`backend/.env.example`](backend/.env.example) for the full list.

| Variable | Purpose |
|---|---|
| `PORT`, `FRONTEND_URL`, `NODE_ENV` | Server URL and production cookie/security behaviour |
| `JWT_SECRET` | Signs session tokens; use a long random value in production |
| `DATABASE_PATH` | Optional path to the JSON database |
| `AI_PROVIDER` | `auto`, `groq`, `ollama` or `off` |
| `GROQ_API_KEY`, `GROQ_MODEL` | Free Groq cloud AI |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Local Ollama fallback |
| `EMAIL_SERVICE`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | Verification and reset email delivery |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Generic SMTP alternative |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS` | Global request limits |

Never commit the real `.env`, `FUTURTEX KEYS.txt`, or a populated `database.json`.

## API overview

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/analyze/privacy` | Privacy policy URL or text |
| `POST` | `/api/analyze/terms` | Terms URL or text |
| `POST` | `/api/analyze/platform` | App URL or policy text |
| `POST` | `/api/analyze/website` | Website credibility |
| `POST` | `/api/analyze/text` | Text provenance |
| `POST` | `/api/analyze/document` | Base64 document + text provenance |
| `POST` | `/api/analyze/image` | Base64 image metadata |
| `POST` | `/api/analyze/video` | Base64 video metadata |
| `POST` | `/api/analyze/refine` | AI-assisted writing refinement |
| `POST` | `/api/auth/register`, `/login`, `/logout` | Account session |
| `POST` | `/api/auth/verify-email`, `/forgot-password`, `/reset-password` | Recovery flows |
| `GET` | `/api/auth/me` | Current user (or `null`) |
| `GET` | `/api/history`, `/api/history/:id` | Saved analyses |
| `GET` | `/api/dashboard/stats` | Dashboard summary |
| `GET/PATCH` | `/api/profile` | Profile, preferences and data export |
| `POST` | `/api/chat` | AI assistant |

Analysis endpoints accept anonymous requests. Signed-in requests are saved to history.

## Security and privacy notes

- Passwords are hashed with bcrypt; session tokens are signed and invalidated through a per-user token version.
- Cookies are `httpOnly`, `SameSite=Lax` and `Secure` in production.
- URL fetching blocks private/loopback hosts and revalidates redirects to reduce SSRF risk.
- Helmet sets a restrictive Content Security Policy; uploads and JSON bodies are size-limited.
- Rate limits cover auth, password reset, analyses, chat and general traffic.
- Uploaded media and documents are processed in memory; only short previews and computed analysis records are stored.
- The app does not ship analytics or advertising trackers.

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

## Deployment

The app is a standard Node service with a persistent JSON file. A small host such as Render, Railway or Fly.io works if you attach a persistent disk for `database.json` (or set `DATABASE_PATH` to a mounted volume).

1. Set `NODE_ENV=production`.
2. Set a long random `JWT_SECRET`.
3. Set `FRONTEND_URL` to the public HTTPS origin.
4. Mount a persistent volume and point `DATABASE_PATH` at it.
5. Add `GROQ_API_KEY` or run Ollama beside the service.
6. Configure SMTP for real verification/reset emails; otherwise those links only appear in development.
7. Put the service behind HTTPS so the `Secure` cookie is sent.

The repository intentionally does not include a live API key, mailbox password or populated database.

## Verification

Useful checks after a change:

```bash
cd backend
node --check server.mjs
node --check routes/analyze.mjs
node --check public/app.js
npm start
```

Then exercise `/api/health`, one policy analysis, one document upload, one image upload and the account flow. The health endpoint reports whether AI and email are configured without exposing secrets.

## Disclaimers

- Policy, terms, platform and website results are automated aids, not legal, financial or security advice.
- Text and document provenance results are probabilistic style indicators, not proof of authorship.
- Image and video checks read metadata only; they do not perform pixel-level or frame-level forensics.
- Writing refinement can change meaning. Review every revision before use.
- Signal and news cards are curated editorial scenarios, not live reporting.

## License

No license file is included. Add one before redistributing the code publicly.
