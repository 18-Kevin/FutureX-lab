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

The app works without an AI provider: deterministic analyzers and the local
detection engine remain available. Optional AI explanations may return a clear
unavailable message; chat and writing refinement were removed.

## Layout

| Path | Purpose |
|---|---|
| `server.mjs` | Express app, security middleware and page routes |
| `config/` | Database, auth, AI, email and validation helpers |
| `middleware/` | Authentication, rate limits and input validation |
| `routes/` | Auth, message/link analysis, authenticity, history and profile APIs |
| `services/` | Policy/website analyzers, authenticity and document extraction |
| `public/` | Static HTML, CSS and vanilla JavaScript |

Uploaded media and documents are processed in memory. Only short previews and computed analysis records are stored.

## Licence

Copyright (c) 2026 FutureX Lab. All rights reserved. Proprietary software; see
[`../LICENSE`](../LICENSE), [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)
and [`../compliance/LICENSING_AUDIT.md`](../compliance/LICENSING_AUDIT.md).
