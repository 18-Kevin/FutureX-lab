# FutureX Lab Public Beta

The owner authorized a fresh production database and confirmed that the legacy
JSON data consists of disposable tests. The Neon database is in AWS Oregon.
The connection string is already saved in Render. Keep it, the existing Brevo
key, the sender and the JWT key in Render secret configuration.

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
