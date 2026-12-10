# Codex progress

## Account reliability

- Working branch: `codex/futurex-product`, based on `d066353`.
- Local Express baseline: 52 backend checks passed after auth changes.
- Recovery regression covers concurrent signup, email verification, single-use password reset, and invalidation of an earlier session. Integration suite: 11 passing.
- The previous Vercel URL returned 404 for the new same-origin authentication API. Render returned 200 for the API and reported JSON storage. Verify the production storage snapshot and ownership before redirecting traffic.
- Active work: original homepage, dedicated authentication and analyzer workspaces. Production email and storage are separate gates.
