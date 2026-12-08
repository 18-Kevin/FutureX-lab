# FutureX Lab backend

The Express server, API routes, analyzers and static frontend for FutureX Lab. See the [root README](../README.md) for the full feature list, configuration and deployment notes.

## Run locally

```bash
npm install
cp .env.example .env    # Windows: copy .env.example .env
npm start
```

Open <http://localhost:3000>. The JSON database is created on first start.

## Checks

```bash
node --check server.mjs
node --check routes/analyze.mjs
node --check public/app.js
npm audit --omit=dev
```

The app works without an AI provider: deterministic analyzers remain available, while chat, AI explanations and writing refinement return a clear unavailable message.

## Layout

| Path | Purpose |
|---|---|
| `server.mjs` | Express app, security middleware and page routes |
| `config/` | Database, auth, AI, email and validation helpers |
| `middleware/` | Authentication, rate limits and input validation |
| `routes/` | Auth, analysis, history, profile and chat APIs |
| `services/` | Policy/website analyzers, media metadata and document extraction |
| `public/` | Static HTML, CSS and vanilla JavaScript |

Uploaded media and documents are processed in memory. Only short previews and computed analysis records are stored.
