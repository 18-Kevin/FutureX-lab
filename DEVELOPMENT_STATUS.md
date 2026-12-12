# FutureX Lab development status

## Current beta checkpoint

Render serves the verified beta candidate `5d73614`. The public Vercel
alias remains on the previous release. The separate synthetic staging
service serves `3bbde99`. Live Neon TLS and the approved Brevo sender
preflight passed. Inbox delivery and live persistence are the release
gates. The legacy JSON recovery requirement is superseded.
[Beta release evidence](BETA_RELEASE.md)

Updated 2026-12-10. Continue on `codex/futurex-product`. The product refresh and
private X Lab AI are already integrated on the branch. This continuation
verified the production mismatch, hardened account-page transitions, fixed
policy URL intake and improved FTE runtime memory. See [commit-by-commit progress](CODEX_PROGRESS.md).

## Product and architecture

| Area | Current implementation |
| --- | --- |
| Public site | Five introductory sections, a separate tool directory, icon navigation, persistent account controls and dedicated sign-in and registration pages. |
| Online tools | Authenticated message, link, website, privacy and terms workspaces. Reports expose the saved verdict, observed evidence, limitations and defensive next steps. Archived results remain in account history. |
| FutureX Trust Engine | FTE 3.1.1 retains the trained 3.1 channel weights and thresholds. The backend, desktop and Trust Lens use the same offline JavaScript engine. |
| X Lab AI | The floating assistant cites saved report evidence after checking ownership on each turn. General English and Hindi guides run in a confirmed browser session and remain available offline in that tab. Optional provider ordering receives approved published tips after consent. |
| Desktop and Trust Lens | Desktop scans text and links locally and explicitly syncs selected results. Trust Lens performs local link and selected-text checks, with opt-in actions for server analysis. |
| Authenticity | Standalone media and writing-authorship grades were retired. The separate maintainer provenance check verifies C2PA material with operator-supplied trust anchors. |
| Accounts and privacy | Session cookies, CSRF, password recovery, email verification, analytics consent, data controls and PostgreSQL or single-instance JSON storage. |

## Verification

- Backend **79 checks passed**, including Chromium journeys, production-mode HTTPS auth, policy URL inputs and encrypted backup envelopes. The isolated PostgreSQL 16 suite passed **12 checks**. These used synthetic data and mail fixtures. A PostgreSQL 16 encrypted dump was restored into a separate local database and matched the source checksum for all three fixture records.
- The staging build passed the GitHub platform check and unsigned Windows,
  Linux and macOS packaging jobs. The Chrome and Edge extension packages
  ran offline in Chrome for Testing. The production dependency license
  audit passed. [GitHub test artifacts](https://github.com/18-Kevin/FutureX-lab/actions/runs/48625896345)
- FTE 3.1.1 reproduced 36,275 complete outputs from 3.1.0 after excluding the version field. Each lookup table uses 128 KiB. The recorded corpus replay measures compatibility and includes development data. [Detection benchmark](DETECTION_BENCHMARK.md) · [Technical specification](FTE_TECHNICAL_SPEC.md)

## Production and release gates

The redesigned application is live on the isolated staging service at
`2ca1878a4c0d40e66f479084080cf77f5a3a3f18`. Chromium
verified the five tools, authentication and session persistence, saved reports
and X Lab AI at the hosted URL. Staging uses synthetic JSON storage.
`/api/version` gives the exact running SHA and FTE 3.1.1. Live email
verification and recovery still need a configured test sender and inbox.
[Hosted staging](https://futurex-lab-staging.onrender.com/)

The public alias still serves the older version and PR #6 is open.
The Render candidate uses the repository root and the approved Neon database.
An encrypted 12-collection synthetic restore passed. Confirm actual email
delivery and persistence before cutover.
[Release blockers](RELEASE_BLOCKERS.md)

The experimental FAEG prototype is available under `ml/faeg/`. Its source
holdouts showed more false alarms, so the app still uses FTE 3.1.1.
The learned models are English SMS and email models. Source-tagged Hindi,
Arabic and German evaluations exposed routing or recall gaps and lack wider
controls. No multilingual readiness claim follows from this replay. The
browser and desktop distributions contain inspectable offline assets.
[Technical disclosure](compliance/FTE_TECHNICAL_DISCLOSURE.md)

## Resume

Fetch the branch from the canonical Git repository and check its current
commit before building. Run the backend from the repository root so
`shared/detection/` is included in the source layout.

```sh
git fetch origin codex/futurex-product
git switch codex/futurex-product
git merge --ff-only origin/codex/futurex-product

npm --prefix backend ci
npm --prefix backend test
npm --prefix backend run build:extension
npm --prefix desktop ci
npm --prefix desktop test
npm --prefix backend run audit:licenses
```

The backend needs Node 20.11 or newer. Chromium or Chrome enables the browser
tests, and Electron needs a display or Xvfb on Linux. Set
`FUTUREX_TEST_POSTGRES_URL` to a fresh local database ending in `_test` for the
PostgreSQL integration run. Keep credentials in the approved secret store.
[Handover](HANDOVER.md) · [Deployment](DEPLOYMENT.md) · [Recovery](RECOVERY.md)
