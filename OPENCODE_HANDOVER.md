# Continue FutureX Lab

Work on `codex/futurex-product` in `18-Kevin/FutureX-lab`. Confirm the latest
remote commit before edits. Keep existing Git history and production intact.
[Handover](HANDOVER.md) · [Development status](DEVELOPMENT_STATUS.md)

## Hosted service

The full app runs at https://futurex-lab-staging.onrender.com/. Consult
`/api/version` for the exact SHA. It uses isolated synthetic data and a
repository-root build. Vercel can build the corrected configuration again.
`futurexlab.vercel.app` still serves the old production application.

Production Render deploy `dep-dcd7ns97lnhs73ar5dug` serves `d066353` with
an ephemeral JSON store. The owner has no backup. Existing access
offers no shell or full export. The secure next step is to obtain a supported
read-consistent export from the provider and verify a restore and checksum.
Use an approved durable PostgreSQL service and actual transactional email
before merging PR #6. Do not restart production to try to obtain its file.

## Verification

```sh
npm --prefix backend test
npm --prefix backend run build:extension
npm --prefix desktop test
npm --prefix backend run audit:licenses
CHROMIUM_PATH=/path/to/chromium node backend/scripts/check-staging-browser.mjs FULL_DEPLOYED_SHA
```

See [deployment](DEPLOYMENT.md), [recovery](RECOVERY.md) and
[release blockers](RELEASE_BLOCKERS.md) for required checks and secure
configuration. Keep credentials, exports and labeled research inputs out of Git.
