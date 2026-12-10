# Deployment guide

FutureX Lab is a Node web service (Express) with a static frontend, an optional
PostgreSQL store and a JSON store for single-instance deployments. The browser
extension and desktop app are separate artifacts; see
[`extension/README.md`](extension/README.md) and
[`desktop/README.md`](desktop/README.md).

This guide covers the shipped software. It is not a legal or security
certification, and a public deployment still needs counsel review and an
operator-specific incident process.

## 1. Requirements

- Node.js >= 20.11 (tested with Node 24.22.3).
- npm 11+.
- A persistent disk for the JSON store, or PostgreSQL for multi-instance
  deployments.
- HTTPS at the public edge. Use `FRONTEND_URL` for the public HTTPS origin, or Render's `RENDER_EXTERNAL_URL` for the default Render hostname.
- A long random `JWT_SECRET`. Generate one with `openssl rand -hex 32` or an
  equivalent password manager.

## 2. Local run

```sh
cd backend
npm install
cp .env.example .env       # Windows: copy .env.example .env
npm start                  # http://localhost:3000
```

The JSON database is created on first start. Tests use isolated databases:

```sh
npm test
npm run build:extension
```

## 3. Production environment

Set at minimum:

| Variable | Purpose |
| --- | --- |
| `NODE_ENV=production` | Secure cookies, stricter defaults |
| `PORT` | Listen port supplied by the host |
| `FRONTEND_URL` | Public HTTPS origin for pages, API, cookies and email links. On Render, omit it to use `RENDER_EXTERNAL_URL` |
| `JWT_SECRET` | Long random signing secret; never reuse a development value |
| `DB_DRIVER` | `json` or `postgres` |
| `DATABASE_PATH` | JSON only, absolute path to an existing database on a persistent disk in production |
| `DATABASE_URL` | PostgreSQL only |
| `PGSSL` | `true` when the provider requires TLS |
| `ADMIN_EMAILS` | Comma-separated operator addresses; bypasses stored roles |
| `CONTACT_EMAIL` | Support inbox for contact-form notices |
| `GOOGLE_SAFE_BROWSING_KEY` | Optional link-reputation key; used only with user consent |
| `EMAIL_TRANSPORT=brevo`, `EMAIL_FROM`, `BREVO_API_KEY` | HTTPS mail for Render Free. Use a sender approved in the provider account and a secure API key binding |
| `EMAIL_TRANSPORT=smtp`, `EMAIL_*`, `SMTP_*` | SMTP mail on a host with an allowed outbound SMTP connection. SMTP remains the default outside the Render blueprint |
| `AI_PROVIDER` / `GROQ_API_KEY` / `OLLAMA_*` | Optional ordering of published guidance |
| `ANALYSIS_RETENTION_DAYS` | Retention window, minimum 30 |
| `RETENTION_INTERVAL_HOURS` | Retention job interval |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS` | General API limit |

Never commit `.env`, `FUTURTEX KEYS.txt`, database files, certificates or
provider keys. `backend/.env.example` is the safe template.

## 4. Storage and backups

### JSON store

- Single instance only. Do not run multiple app instances against one JSON
  file.
- Keep `DATABASE_PATH` on a persistent volume. The old Render blueprint used a
  1 GB disk at `/var/data`; the current free-tier blueprint does not, because
  Render free web services have no persistent disk. Use PostgreSQL for durable
  storage on the free plan, or an operator-approved paid plan with a disk.
- Back up with the shipped verified copy tool:

  ```sh
  cd backend
  npm run backup:json
  # writes backups/futurex-json-<timestamp>.json and prints a SHA-256
  ```

  Copy the backup off the host. A backup on the same disk does not survive disk
  loss. Test a restore periodically; see [`RECOVERY.md`](RECOVERY.md).
- The app writes atomically through a temporary file and keeps a
  `.corrupt-<timestamp>` copy if JSON parsing fails at startup. Do not delete
  that file during an incident.

### PostgreSQL

- Preferred for multi-instance or managed hosting.
- Back up with the provider's managed snapshot feature and a scheduled
  `pg_dump` if available. Store dumps encrypted off-host.
- Test the migration on a copy before switching a live service.

  ```sh
  cd backend
  npm run migrate:postgres -- --source ./database.json
  ```

- The adapter creates the `fx_records` table and indexes at startup. It stores
  collection records as JSONB; see `backend/config/postgresStore.mjs`.
- PostgreSQL 16 integration, repeatable migration and encrypted backup restore
  passed with synthetic records locally. Verify provider connectivity,
  persistence and restoration before a public cutover.

## 5. Render blueprint

`render.yaml` defines a **free-tier** Node web service with `/api/health` as the
health check and PostgreSQL for durable storage. Free Render web services do
not provide a persistent disk, so the blueprint does not request one. To
deploy:

1. Build from the repository root using `npm --prefix backend ci --omit=dev`
   and start with `npm --prefix backend start`. A backend-only build context
   omits the shared detection modules. In a dashboard-managed service, clear
   its Root Directory before changing the build and start commands.
2. Create or update the intended service during the verified cutover.
3. Set `DATABASE_URL` (a free PostgreSQL tier from a provider such as Neon or
   Supabase is enough for evaluation), `ADMIN_EMAILS`,
   `CONTACT_EMAIL` and any provider keys in the dashboard. Do not put secrets in
   the YAML.
4. Do not switch to the JSON driver on the free plan: the filesystem is
   ephemeral. Use PostgreSQL, or ask the owner to approve a paid plan with a
   persistent disk.
5. Run the migration once if importing an existing JSON database:

   ```sh
   cd backend
   npm run migrate:postgres -- --source ./database.json
   ```

6. Confirm `/api/health` returns `200` with `checks.storage.ok: true`.

The health endpoint reports storage latency and driver, not secrets. A `503`
means the storage check failed; check the disk, database connection and logs
before restarting.

## 6. Email, AI and link reputation

- **Email:** [Render Free blocks outbound SMTP ports 25, 465 and 587](https://render.com/docs/free#other-limitations).
  Gmail SMTP cannot deliver mail from that service. Configure an approved sender
  address and a free HTTPS transactional mail allowance through the provider.
  Store `BREVO_API_KEY` in the service's secret configuration. Run
  `node backend/scripts/verify-email-transport.mjs` from a staging runtime with
  the intended secret bindings, or `node scripts/verify-email-transport.mjs`
  from the `backend` directory. The preflight checks the configured transport
  and active sender. Then confirm actual signup and recovery delivery to a
  controlled inbox. Production never includes token links in API responses.
  SMTP remains available on hosts that allow it.
- **X Lab AI:** built-in guides and private report explanations work with
  `AI_PROVIDER=off`, the default. Optional `groq`, `ollama` or `auto` configuration
  orders secondary tips for consented published guides. Keep private report
  data and typed questions on FutureX. Use a verified free plan or a model
  on equipment already operated by the project. The default shared provider
  deadline is 1.8 seconds. Timeouts, quota limits and invalid outputs fall
  back to the same published guide.
- **Safe Browsing:** optional. It is called only when the user consents to link
  reputation and the key is configured. Live calls are unverified in this
  repository; tests force the key empty.

## 7. Reverse proxy and security

- Terminate TLS at the edge and forward `X-Forwarded-Proto` correctly.
- Keep `trust proxy` behaviour consistent with the host; rate limiting uses the
  effective client address.
- Do not expose the JSON database, `.env`, backups or logs as static files.
- Restrict admin access with `ADMIN_EMAILS` and strong account security.
- Rotate `JWT_SECRET` only with a planned sign-out of all users.
- Review Helmet/CSP changes whenever adding a remote script, font or image
  source.
- The app does not ship advertising analytics. Optional first-party analytics
  is consent-gated.

## 8. Deploy and roll back

1. Run the full backend suite.
2. Build extension packages and the desktop installer from the same commit.
3. Deploy the backend.
4. Check `/api/health`, then sign in, run the five security analyzers, open a saved report and verify its
   evidence explanation in X Lab AI.
5. Roll back the service to the previous release if health or a critical flow
   fails. Database changes are additive in the current schema; restore from a
   backup if a migration or data change is involved.

The desktop installer and extension packages are versioned separately. Keep
the previous installer and package zips until the new release has been
verified.

## 9. GitHub Pages

GitHub Pages is not used for the app. If the repository's Pages setting still
expects a `docs/` directory, disable Pages or point it at the intended static
site. Do not add internal compliance documents under `docs/`; this repository
keeps them in `compliance/` so a Pages setting cannot publish them
accidentally.

## 10. Release checklist

- [ ] `backend/npm test` passes.
- [ ] `desktop/npm test` passes.
- [ ] `node scripts/license-audit.mjs` passes.
- [ ] `/api/health` returns `200` and storage is healthy.
- [ ] Verification and password recovery received at the controlled test inbox.
- [ ] PostgreSQL restore verified if PostgreSQL is used.
- [ ] Safe Browsing verified with a test key if enabled.
- [ ] Extension packages regenerated and loaded from `dist/`.
- [ ] Windows installer rebuilt and verified with
      `desktop/scripts/verify-installer.ps1`.
- [ ] Legal pages reviewed for the deployment jurisdiction.
- [ ] Backups scheduled and a restore test recorded.


## Same-origin release and GitHub Pages

The live Render service is `futurex-lab-api`. Both pages and `/api` will
use `https://futurex-lab-api.onrender.com`. The existing service emits the
Vercel hostname in CORS, which is also the legacy configuration used by the
email link builder. Clear its old `FRONTEND_URL` so Render supplies the
canonical hostname. A verified custom domain can be set explicitly later.

### Release sequence

1. Record the live Render and Vercel deployment revisions and service settings.
   Confirm where the current JSON data is stored. Obtain a read-consistent
   export, encrypt it, and store the checksum and original deployment
   details. Restore a copy and check user, analysis and pending-token
   counts. Use synthetic accounts for browser and mail tests. Keep the active
   JWT signing key in secret configuration. Switching browser hosts requires
   a fresh sign-in because the session cookie is host-only.
2. Stage the reviewed Render revision from the repository root. The existing
   service has `rootDir=backend`. Clear that setting and use
   `npm --prefix backend ci --omit=dev` and `npm --prefix backend start`.
   Use an isolated restored PostgreSQL database and test HTTPS account
   flows with the actual approved mail sender. A production-mode JSON
   configuration points to an existing file using an absolute path.
3. With a verified backup and rollback procedure, migrate the consistent
   production snapshot, verify the import and release the canonical Render
   origin. Run the read-only smoke check against it before routing traffic.

   ```sh
   node backend/scripts/check-auth-origin.mjs https://futurex-lab-api.onrender.com
   ```

4. Promote the Vercel redirect deployment from the repository root only after
   the Render checks pass. The root `vercel.json` serves a static legacy alias
   and sends a reversible HTTP 303 to the same path at Render. The 303
   makes a stale form's redirected request a navigation without replaying
   credentials. Check the preserved query with a synthetic email-link marker.

   ```sh
   node backend/scripts/check-auth-origin.mjs https://futurex-lab-api.onrender.com https://futurexlab.vercel.app
   ```

5. Confirm the desktop and extension API settings point directly to the
   Render origin. If rollback is needed, restore the recorded Vercel and
   Render deployment settings and follow [RECOVERY.md](RECOVERY.md) for
   storage reconciliation. Preserve writes accepted after cutover before
   considering a snapshot restore.

The existing GitHub Pages documentation URL answered HTTP 200. The branch
contains an isolated `docs/` publishing source and a manual
`Publish FutureX documentation` workflow. Choose **GitHub Actions** under
**Settings → Pages** and run the workflow from an approved `main` revision.
The workflow publishes only the static documentation folder. Route the
application and authentication through the Express service.

Google sign-in needs an approved OAuth client, exact return URLs and secure
linking to existing verified accounts. Passkeys need a long-lived WebAuthn
relying party ID and tested account recovery. Both are deferred until the
production origin and recovery mail are verified.

### Automated release verification

Require the `FutureX verification` checks for changes to `main`. Review the
pull request and finish the data and email prerequisites before the first
merge. Configure Render to deploy after checks pass. The separate
`FutureX live verification` workflow runs only after a successful verification
run on a push to `main` and is safe to run again from that branch. Keep it
outside the set of pre-deployment required checks so it can wait for Render.

The live workflow checks the full deployed Git SHA, PostgreSQL health, declared
mail configuration, anonymous HTTPS auth routes and both Vercel redirect paths.
It does not create accounts or send mail. Actual delivery still requires
verification and reset links sent to the controlled inbox during release
acceptance. A run reports failure if a successful push did not reach the
application. Use its read-only probes from a workstation with Node 24:

```sh
FUTUREX_EXPECTED_COMMIT="$(git rev-parse HEAD)" node backend/scripts/check-auth-origin.mjs \
  https://futurex-lab-api.onrender.com https://futurexlab.vercel.app
```

The first release has two routing changes. Keep Vercel promotion paused until
Render has passed its standalone checks on the restored database. After the
first promotion, Vercel remains a stable redirect while verified changes to
the Render service deploy from `main`. Retrieve unsigned desktop installers
and unpublished Trust Lens bundles from the matching verification run while its
three-day test artifacts are available.
