# FutureX Lab Public Beta

The owner authorized a fresh production database and confirmed that the legacy
JSON data consists of disposable tests. The Neon database is in AWS Oregon.
The connection string is already saved in Render. Keep it, the existing Brevo
key, the sender and the JWT key in Render secret configuration.

## Public release, 2026-12-12

- https://futurexlab.vercel.app/ opens FutureX Lab Public Beta 2.2.0 with
  FTE 3.1.1 and commit `de098303f48468f6a47b6640981c5e104d2abcd0`. The
  Vercel alias is on `dpl_CRMwdHpbQD5gQv6UFCXCi7nu77Jr`. Render deploy
  `dep-dcejtv4nqljs739s5chg` serves the same revision over HTTPS.
- PR #6 integrated Codex and OpenCode through the tested PR #8 branch. PR #7
  and PR #8 are merged by ancestry. PR #10 added explicit production and
  preview root redirects after the wildcard route returned the static
  fallback at `/`. Paths and verification link queries were preserved.
- The release passed platform CI, the three unsigned build jobs, and the
  post-deployment origin check. Brevo delivered verification, sign-in and
  recovery messages at the exact production revision. The two emailed links
  worked and recovery revoked the previous session. Chromium starting at the
  public URL verified the homepage, legacy URLs, five workspaces, email mode,
  X Lab AI, saved reports, feedback, administrator boundaries and mobile
  layout. The synthetic account and inbox were deleted. Eight concurrent
  read-only version checks all returned the expected SHA, with a 652 ms
  median and 717 ms maximum from the test runner, including both origins.
- The existing free Render service deploys from `main` after passing checks.
  Existing secrets and the Neon database were retained. The Blueprint source
  remains paused because Render rejected switching its source branch. The
  service itself is configured for `main` and deployed this release automatically.

### Rollback and branch review

For an application rollback, use Render deploy `dep-dcejtq95efls738tnqig`
(`ffdf7dd`) and retain the current Neon binding and Vercel route. Check health,
email and the expected rollback SHA. An isolated rehearsal previously showed
that a prior beta adapter could read a newer account and report. For a Vercel
routing emergency, the pre-beta alias deployment is `dpl_3eus92mrUFenhdNuj8Jm111vPriE`.
Recover database data only through a verified backup and an isolated restore.

Keep `main`, `codex/futurex-product` and `opencode/product-experience`.
`codex/opencode-beta-integration`, `feature/footer-legal`,
`feature/hero-redesign-prod` and `fix/vercel-csp-headers` are fully reachable
from `main` and can be archived. Preserve `qa/futurex-beta-live` for PR #9's
distinct hosted QA workflow and `improve/auth-backend` for its separate
historical MongoDB implementation. This release removed no branches.

[Release CI](https://github.com/18-Kevin/FutureX-lab/actions/runs/48974547305) · [Live verification](https://github.com/18-Kevin/FutureX-lab/actions/runs/48974663259)

## Launch order

1. Keep the public Vercel alias on its current deployment while preparing
   the Render release. The old Render Blueprint manages the separately
   named `futurex-lab` service. Adopt only `futurex-lab-api` in an explicitly
   reviewed, free-only plan using `deploy/render-beta-candidate.yaml`.
2. Build from the repository root. The candidate binds the checked development
   branch, disables auto-deploy and requires an authenticated Brevo sender
   preflight. Confirm Render starts on verify-full PostgreSQL TLS, initializes
   the schema, reports the expected app, engine and full Git SHA, and runs
   account and analyzer checks on the candidate origin.
3. Confirm that verification, login alerts and password recovery actually arrive
   at a controlled test inbox. Use synthetic accounts and confirm data survives
   a service restart. Verify backup and recovery using an isolated restore target
   and keep the disposable legacy JSON out of the new database.
4. Review and merge PR #6. Switch the adopted resource to the root `render.yaml`
   for `main` with deploy-after-checks. Promote the corrected Vercel 303 only
   after the expected Render revision and account flows pass.
5. Verify the public Vercel URL, canonical Render page, routes and version. Store
   the previous deployment IDs and preserve the new database during any
   rollback of application code or alias routing. [Recovery](RECOVERY.md)

The public release preflight expects hosted PostgreSQL TLS and a declared
HTTPS mail transport. The separate sender preflight checks the provider account
and sender without sending a message. A provider receipt does not prove inbox
delivery. Keep links and recipient information out of public logs.

```sh
FUTUREX_EXPECTED_COMMIT="$(git rev-parse HEAD)" node backend/scripts/check-auth-origin.mjs \
  https://futurex-lab-api.onrender.com https://futurexlab.vercel.app
```

## Earlier candidate checkpoint, 2026-12-12

- Render candidate `5d73614a34456dcfccb80a9fb91e0c6058317d1c` is live on
  `https://futurex-lab-api.onrender.com/` in deploy
  `dep-dcein5mgekts73c11obg`. Root Directory is `.`. Candidate deploys are manual.
- Neon certificate verification and clean initialization passed from that
  runtime. The Brevo HTTPS preflight confirmed the approved sender. Actual
  inbox delivery and the cross-redeploy account check are still pending.
- Hosted sign-in, registration, verification and reset pages, anonymous
  account API, secure CSRF, health and version checks passed. Ten concurrent
  read-only probes had a 166 ms median and a 346 ms maximum on that runner.
- Isolated staging at `https://futurex-lab-staging.onrender.com/` serves
  `3bbde99a3c7068dec7b34b9fc4b945620c673578`. Chromium passed the five workspaces,
  FTE 3.1.1, X Lab AI, session reload, responsiveness and test account cleanup.
- An encrypted, checksummed PostgreSQL 16 archive restored exactly 12
  synthetic records into a separate database. This rehearsal used no live
  accounts. Neon point-in-time recovery has yet to be exercised.
- PR #6 and the public Vercel alias remain held for the inbox and live
  persistence checks. The prepared main-branch Blueprint plan switches the
  same service to deploy-after-checks. Old JSON recovery is closed.

[Hosted acceptance](https://github.com/18-Kevin/FutureX-lab/actions/runs/48967490732) · [Encrypted recovery rehearsal](https://github.com/18-Kevin/FutureX-lab/actions/runs/48967933227)

### Hosted storage probe

The candidate can verify Neon account and report persistence independently of
mail delivery. The startup probe takes a temporary 32-character hexadecimal
`BETA_PERSISTENCE_PROBE_ID` and `BETA_PERSISTENCE_PROBE_PHASE` on the **candidate
Render service only**. Deploy the tested SHA first with phase `seed` and check
for the successful synthetic-write log. Start a second deployment of the same
SHA with phase `verify`. Check for `account and report survived redeployment;
fixture removed` before marking persistence passed. A log that says the fixture
is already absent does not prove a previous deployment persisted it. Clear both
temporary variables after checking. The probe uses a reserved mailbox and sends
no mail. It cannot remove a record whose fixture marker does not match.

After the candidate checks pass, confirm controlled inbox delivery before
merging or promoting the Vercel alias.

### Hosted persistence result, 2026-12-12

The Render candidate runs app 2.2.0, FTE 3.1.1 and commit `74538d0`.
Deploy `dep-dcej74mk1f9s73agjl50` created the synthetic account and report.
Separate deploy `dep-dcej7teq1p3s73eofd70` read both records from Neon, removed
the fixture, and passed the HTTPS origin and version preflight. Both probe
variables were cleared without another deploy. The test never addressed
a real mailbox. The controlled inbox test remains the launch gate.
The earlier candidate `dep-dcein5mgekts73c11obg` is retained for code
rollback using the same Neon database. The public Vercel alias is unchanged.

The staging refresh `fc76713` passed the hosted Chromium synthetic journey.
A separate PostgreSQL rehearsal wrote a newer-release account and report,
then read them with the previous beta adapter `5d73614` before cleaning up.
Use the earlier known build and database binding during a code rollback.

### Inbox delivery and integration

On candidate `74538d0`, the verification, sign-in and password-reset emails
all reached a synthetic test inbox via Brevo. The emailed links opened on the
canonical HTTPS origin and completed each flow. Password reset invalidated the
previous session, rejected the old password and allowed the replacement. The
verified account opened its dashboard and ran an analyzer. The account and
mailbox were deleted after testing.

PR #6 is the release vehicle and now includes the tested integration branch
from PR #8, which contains the OpenCode changes from PR #7. PR #9 is a separate
hosted QA workflow. Repeat the browser and inbox checks against the combined
revision before the public alias is moved.
