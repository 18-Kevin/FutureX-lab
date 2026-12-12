# OpenCode product experience progress

Branch: `opencode/product-experience`

Base: `origin/codex/futurex-product` at `5d73614` (rebased after the Neon/TLS
release-preparation commits)

Updated: 12 December 2026

This branch contains product-experience work only. It does not change FTE
3.1.1 detection rules, verdict thresholds, FAEG, account ownership checks or
production infrastructure. All new product surfaces are additive and use the
existing same-origin API, storage and consent model.

## What is complete

### X Lab AI

- Structured, multilingual local knowledge base in
  `backend/public/assistant-knowledge.mjs`, covering FutureX/FTE, reports,
  cyber safety, scams, privacy, accounts, navigation, digital safety and
  data rights in English, Hindi and Hinglish.
- Intent detection, semantic retrieval, contextual follow-ups and source
  labels in `backend/public/assistant-guides.mjs` and
  `backend/public/assistant-ui.mjs`.
- Local guidance remains available without a paid provider. Report
  explanations still require ownership, and report text is never sent to an
  external model.
- The assistant API keeps the published `source` contract: `guide` for
  built-in help, `report` for owned reports and `conversation` for social
  greetings.
- `backend/tests/assistant-eval.test.mjs` and
  `backend/tests/fixtures/assistant-eval.mjs` cover 48 retrieval and
  no-answer cases, language switching, follow-ups and report-scope guards.

### Beta feedback

- Shared contract in `backend/config/feedback.mjs`: categories, priority,
  bounded fields, legacy status normalization and consent rules.
- Voluntary feedback supports ratings, usability notes, feature requests,
  bugs and suspected detection errors.
- A private analysis can be attached only after an explicit
  `consentToAttach: true`, an ownership check and a server-rebuilt summary.
- Admin API supports search, status/category/priority filters, triage
  updates and resolution timestamps.
- Dashboard form, report selector and consent copy are wired in
  `backend/public/dashboard.html` and `dashboard.js`.
- `backend/tests/feedback.test.mjs` covers normalization, consent,
  sanitization and filters; integration coverage verifies ownership and
  admin triage.

### Founder Command Center

- Admin overview in `backend/routes/admin.mjs` exposes live activity,
  account and growth estimates, auth/session approximations, analyzer
  usage, consent-gated geography and device aggregates, errors, feedback,
  email delivery logs, infrastructure health, retention and audit entries.
- `backend/public/admin.html`, `admin.js` and `admin-charts.js` render
  dependency-free responsive SVG charts, a country bubble map, a feedback
  inbox, accounts, audit trail and an explicit privacy note.
- The UI labels estimates and empty states truthfully. It never claims
  server-side session inventory, precise location, raw report text or
  delivery data that is not recorded.
- `GET /api/admin/summary` and `POST /api/admin/summary/email` provide an
  aggregate founder summary; `npm --prefix backend run summary:founder`
  produces the same summary for an operator cron or email job.
- `backend/tests/integration.test.mjs` verifies admin restriction,
  aggregates, feedback filtering/triage, summary privacy and the 503
  response when email is not configured.

### Public Beta surfaces

- `backend/public/help.html` and `help.js`: searchable FAQs and tutorials
  for checks, evidence, privacy, accounts and exports.
- `backend/public/status.html` and `status.js`: live storage, FTE, X Lab AI
  and email status from existing `/api/health` and `/api/version` data.
- `backend/public/changelog.html`: Public Beta release notes and scope
  statement.
- `backend/public/onboarding.html` and `onboarding.js`: five-step product
  tour with keyboard and reduced-motion support.
- Dashboard additions: onboarding checklist, notification list, email
  preference group, searchable history and a safe CSV report-index export
  with formula-injection neutralization.
- `/help`, `/status`, `/changelog` and `/onboarding` are registered in
  `backend/server.mjs`.

### Transactional email

- Branded Public Beta layout and footer in `backend/config/email.mjs`.
- Improved verification, welcome, login alert, suspicious-login, password
  reset/change, feedback acknowledgement and account-deletion templates.
- Welcome email is sent after verification; feedback acknowledgement is
  sent after submission when transport is configured.
- Founder summary email is aggregate-only. No report text, account
  identifiers or secrets are included.
- Email delivery remains optional and never blocks the in-app flow.

### Desktop app

- First-run welcome guide with offline-first explanation, example message
  and persisted dismissal in `desktop/src/store.mjs` and
  `desktop/renderer/index.html`.
- Offline help and recovery card covering clipboard, failed scans, sync
  failures and rejected tokens.
- Sync status facts (local checks, sync state and token storage), an
  optional connection test and clearer disconnect copy.
- Retry actions for failed scans, history loads and update checks; a fatal
  recovery screen when the local bridge or engine cannot start.
- Skip link, visible focus states, labelled sections, keyboard tablist and
  programmatic view-title focus after navigation.
- No detection, clipboard, sync or CSP behaviour was changed.

### Trust Lens

- Help and status links alongside privacy in the popup footer.
- Account-status dot now has a dynamic accessible label.
- Focus moves to the main panel after a successful connection, with a
  visible focus treatment.
- Existing offline checks, explicit permission prompts and confirmation
  dialogs are unchanged.

## Verification

Run from the repository root:

```sh
npm --prefix backend test
npm --prefix backend run test:browser
npm --prefix desktop test
npm --prefix backend run audit:licenses
```

Latest local results:

- `npm --prefix backend test`: **96 tests, 94 pass, 2 skipped**. The two
  skips are environment-gated OpenSSL HTTPS fixtures.
- `npm --prefix backend run test:browser`: **7/7 pass**. Covers consent and
  registration, legal pages, phone-sized assistant guidance, help/status/
  changelog/onboarding, founder command center with synthetic data, feedback
  triage and an admin mobile-width check.
- `npm --prefix desktop test`: **17/17 pass**, including the updated
  first-run guide, offline help, navigation focus and settings assertions.
- `node --check` passes for the changed renderer, extension and test files.

The browser and desktop suites use temporary data directories and synthetic
accounts. No live database, production deployment, inbox or store account is
touched.

## Backend data that is still approximate

The command center intentionally does not invent missing data. Current
sources and limits:

| Surface | Current source | Limitation |
| --- | --- | --- |
| Live activity | Consent-gated `events` | Only visitors who opted into analytics appear. |
| Active accounts | Last sign-in on user records | Approximate, not a live session count. |
| Sessions | Signed HTTP-only cookie + `tokenVersion` | No server-side session inventory exists. |
| Auth events | User stats and `security_events` | Routine login failures/verifications are not all persisted as events. |
| Geography | Analytics country and last sign-in country | Country level only; no precise location or raw IP. |
| Devices | Event device label and last sign-in platform | Coarse browser/OS families, not fingerprints. |
| Email delivery | `notification_log` | Verification and reset sends are not yet logged. |
| Retention | User/analysis/event counts | No cohort activation or D1/D7/D30 series yet. |

## Proposed contracts for Codex

These are additive, admin-only aggregate contracts. Do not expose account
identifiers, raw IP addresses, email addresses, message bodies, report text
or per-user browsing trails.

### 1. Session inventory

```http
GET /api/admin/sessions?window=24h
```

```json
{
  "generatedAt": "2026-12-12T00:00:00.000Z",
  "window": "24h",
  "totals": {
    "signedIn": 0,
    "activeSessionsEstimate": 0,
    "revokedTokens": 0
  },
  "byDevice": [{ "label": "Chrome / Windows", "count": 0 }],
  "byCountry": [{ "label": "IN", "count": 0 }],
  "note": "Aggregate only; no individual session history."
}
```

If Codex introduces a server-side session table, the totals can become exact.
Until then the endpoint can return the same approximations already derived
from `stats.lastLoginAt`, `tokenVersion` and extension-token activity.

### 2. Auth event aggregates

```http
GET /api/admin/auth-events?days=30
```

```json
{
  "totals": {
    "registrations": 0,
    "verifications": 0,
    "loginSuccess": 0,
    "loginFailure": 0,
    "passwordResetRequested": 0,
    "passwordChanged": 0,
    "accountDeletions": 0,
    "suspiciousLogins": 0
  },
  "daily": [{ "date": "2026-12-12", "logins": 0, "failures": 0 }],
  "recent": [{ "type": "loginFailure", "country": "IN", "device": "Chrome / Windows", "at": "…" }],
  "note": "Counts and coarse context only; no emails, IPs or user IDs."
}
```

### 3. Email delivery aggregates

```http
GET /api/admin/emails?days=30
```

```json
{
  "configured": true,
  "transport": "smtp",
  "byTemplate": [{ "template": "welcome", "sent": 0, "failed": 0 }],
  "recentFailures": [{ "template": "verification", "reason": "transport", "at": "…" }],
  "note": "No recipients, message bodies or provider credentials."
}
```

Verification and reset sends need to be added to `notification_log` before
this can be complete.

### 4. Retention and activation cohorts

```http
GET /api/admin/retention?days=30
```

```json
{
  "active": { "daily": 0, "weekly": 0, "monthly": 0 },
  "cohorts": [
    { "week": "2026-12-01", "signups": 0, "activated": 0, "d1": 0, "d7": 0, "d30": 0 }
  ],
  "note": "Consent-gated analytics only; denominators are documented with each rate."
}
```

Activation should mean an account that completed at least one saved analysis
or explicitly opened the dashboard, not merely a page view.

### 5. Founder summary scheduling

The existing aggregate payload can be mailed with:

```sh
npm --prefix backend run summary:founder
npm --prefix backend run summary:founder -- --send
```

An operator cron or systemd timer should supply the approved recipient through
the existing environment configuration. Do not hard-code recipients or commit
mail credentials.

## Privacy and consent boundaries

- Analytics, country and device aggregates come only from consent-gated
  events or the last sign-in record.
- No raw IP address, password, token, uploaded file or report text is stored
  in analytics.
- Feedback attachment is opt-in, ownership-checked and rebuilt from the
  stored report; the requester cannot inject arbitrary analysis text.
- Admin endpoints are restricted to configured admin emails and write audit
  entries for overview views, triage and summary requests.
- Desktop detection and clipboard behaviour remain local. Trust Lens keeps
  its existing explicit permission and confirmation model.
- No paid provider, paid analytics service or new third-party dependency was
  added. Charts are inline SVG and local.

## Remaining work and blockers

- Production cutover, real email delivery, code signing, store publication
  and live PostgreSQL verification remain operator-dependent. This branch
  does not change production.
- Codex owns FTE detection, FAEG, advanced ML and the backend contracts listed
  above. Implement them only after review; do not fork storage or replace the
  existing architecture.
- True session counts, routine auth-event counts, complete email delivery
  metrics and activation cohorts need the contracts above.
- The desktop installer remains unsigned until an Authenticode certificate is
  configured.
- The two skipped backend tests require OpenSSL and are not product failures.

## Review path

1. Review this branch against `codex/futurex-product`.
2. Run the backend, browser and desktop commands above.
3. Check `/help`, `/status`, `/changelog`, `/onboarding`, the dashboard and
   the founder command center with synthetic accounts.
4. Confirm the assistant still returns `guide` for local help and never sends
   private report content to a provider.
5. Merge only after the API contracts and production rollout are approved by
   the Codex/operator side.
