# FutureX Lab handover

Continue the existing product on `codex/futurex-product` in
`18-Kevin/FutureX-lab`. Fetch the remote branch, verify the working tree
and follow the current status before changing traffic or storage.
[Development status](DEVELOPMENT_STATUS.md) · [Progress log](CODEX_PROGRESS.md) ·
[Product experience progress](OPENCODE_PRODUCT_PROGRESS.md)

## Public Beta deployment

The owner authorized fresh production PostgreSQL. The saved Neon binding
initialized an empty database on the old Render release. Use the reviewed
deployment plan in [Public Beta release](BETA_RELEASE.md) for the new code.
The legacy snapshot search is closed.

## Live state

- Full isolated preview: https://futurex-lab-staging.onrender.com/.
  The last verified application commit is
  `fc767134b8ed93699b54d02621a5fa98928e9f6b`, Render deploy
  `dep-dcejategekts73c2vmng`. `GET /api/version` confirms the running
  SHA. The service has auto-deploy disabled and uses disposable
  synthetic data.
- The Render candidate `74538d0` is live, with verified Neon TLS and an
  approved Brevo sender. A synthetic account and report survived redeploy.
  Verification, sign-in and password recovery reached a controlled QA inbox.
  Repeat those flows against the combined Codex and OpenCode release.
- Leave the public alias on its existing deployment until the candidate
  passes the database, mail and origin checks.

## Product experience branch

`opencode/product-experience` is based on `codex/futurex-product` at
`5d73614`. It adds the local X Lab AI knowledge base, consent-gated beta
feedback and admin triage, the Founder Command Center, branded transactional
email improvements, searchable history and CSV report index, Public Beta help,
status, changelog and onboarding pages, plus desktop and Trust Lens
onboarding, offline help, recovery and accessibility polish. It does not alter
FTE 3.1.1 or detection verdicts. The integration at `bb9da18` also contains
reviewed account-deletion and ownership protections. Its ancestry is included
in `codex/futurex-product` so PR #6 carries both sets of changes.
See [OPENCODE_PRODUCT_PROGRESS.md](OPENCODE_PRODUCT_PROGRESS.md) for the file
map, test results, privacy boundaries and the additive admin API contracts.

## Where to start

- `shared/detection/` contains FTE 3.1.1, a browser-safe offline engine. Keep
  network enrichment in the backend and keep language-model output out of
  verdicts. See the precision, recall, calibration and limitation records.
  [Engine specification](FTE_TECHNICAL_SPEC.md) · [Benchmarks](DETECTION_BENCHMARK.md)
- `backend/` owns authentication, policy and website retrieval, reports,
  consent, email, databases and the private report assistant. The browser
  separately runs built-in guidance without a provider.
- `desktop/` and `extension/` bundle the same engine. Desktop
  uses a sandboxed renderer with explicit clipboard and sync actions.
  Trust Lens uses explicit browser permissions and optional server checks.
- `render.yaml`, `DEPLOYMENT.md` and `RECOVERY.md` cover the same-origin
  release, encrypted storage recovery and the backup schedule.
  [Deployment guide](DEPLOYMENT.md) · [Recovery guide](RECOVERY.md)

## Re-run the checks

```sh
npm --prefix backend ci
npm --prefix backend test
npm --prefix backend run build:extension
npm --prefix desktop ci
npm --prefix desktop test
npm --prefix backend run audit:licenses
```

Use a fresh local PostgreSQL test database with
`FUTUREX_TEST_POSTGRES_URL` when running
`npm --prefix backend run test:integration`. Production-mode account tests
use a local email fixture. The scheduler files in `ops/systemd/` can be
checked with `systemd-analyze verify`. The backup tests use temporary keys
and synthetic dump content.

The hosted smoke needs the full SHA shown by the Render deployment.

```sh
CHROMIUM_PATH=/path/to/chromium node backend/scripts/check-staging-browser.mjs FULL_GIT_SHA
```

## First release actions

1. Confirm durable Neon TLS and synthetic retention across a redeploy.
   Verify recovery and record the rollback procedure before changing traffic.
2. Stage the root-level Render build against isolated storage. Confirm
   the canonical HTTPS origin and actual branded email delivery from the
   approved sender. Re-run the origin preflight before any alias change.
3. Configure the approved production database and off-host backups. Rehearse
   restore and monitor completed archive age before enabling the schedule.
4. Verify distribution on signed desktop builds and through the owner’s
   browser store accounts. License, trademark, visibility and publishing
   decisions require the owner and qualified review.
5. Obtain independent contemporary benign and malicious controls before
   expanding detection claims. Keep evaluation inputs and user data outside
   the public repository.

The old incremental bundle and original milestone commands are historical.
Resume from the current remote branch. No production cutover, billing change,
store publication or repository visibility change was performed in this pass.
[Release blockers](RELEASE_BLOCKERS.md)
