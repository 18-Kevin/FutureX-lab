# Continue FutureX Lab

Work on `codex/futurex-product` in `18-Kevin/FutureX-lab`. Confirm the latest
remote commit before edits. Keep existing Git history and production intact.
[Handover](HANDOVER.md) · [Development status](DEVELOPMENT_STATUS.md)

## Hosted service

The full app runs at https://futurex-lab-staging.onrender.com/. The last
verified build is `3bbde99a3c7068dec7b34b9fc4b945620c673578`. Consult
`/api/version` for the exact running SHA. It uses isolated synthetic data and a
repository-root build. Vercel can build the corrected configuration again.
`futurexlab.vercel.app` still serves the old production application.

The Render candidate `5d73614` is live with fresh Neon storage and the
approved Brevo sender preflight. The public alias is held for inbox delivery
and persistence across redeploy. Use the [Public Beta release plan](BETA_RELEASE.md). OpenCode should
continue product work on its separate branch and preserve the existing
authenticated endpoints, consent semantics and FTE 3.1.1 contract.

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

## Detection research

Run `node --test ml/faeg/evidence.test.mjs` and
`node ml/faeg/benchmark.mjs /private/path/examples.jsonl` after preparing the
pinned inputs. FAEG remains experimental and the staging application uses
FTE 3.1.1. Prioritize independent two-class contemporary SMS and email
controls in English, Hindi and Hinglish. Benchmark no-fit cohorts before
using any candidate in production. [Architecture and protocol](ml/faeg/README.md)
