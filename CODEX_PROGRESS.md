# Codex progress

## Account reliability

- Working branch: `codex/futurex-product`, based on `d066353`.
- Local Express baseline: 52 backend checks passed after auth changes.
- Recovery regression covers concurrent signup, email verification, single-use password reset, and invalidation of an earlier session. Integration suite: 11 passing.
- The previous Vercel URL returned 404 for the new same-origin authentication API. Render returned 200 for the API and reported JSON storage. Verify the production storage snapshot and ownership before redirecting traffic.
- The homepage, dedicated account pages and six workspaces are implemented. Chromium verified account navigation, cookie rejection, saved report explanations and analysis at widths of 1440, 768 and 390 pixels.

## Product experience

The first five sections introduce the brand, problem, engine, product ecosystem and privacy choices. The sixth links to workspaces. The message and link scanner, policy and terms analyzers, website credibility check and provenance view each have their own authenticated URL. The former app-policy workflow remains compatible through its API for existing clients and saved history. The public interface no longer offers news, alternate scanner tabs or the app-policy selector.

X Lab AI explains an owned saved report using its evidence and provides built-in defensive security guidance. For general topics, it can request an AI answer after separate consent. Only the selected published question goes to the provider. In-browser reports stay on FutureX, and the assistant cannot write or change a verdict.

## FutureX Trust Engine 2.1

Short samples with no usable evidence receive an explicit uncertainty outcome. Unsupported scripts no longer run through the English model by default. The research audit found 97 normalized test templates overlapping the old training or validation sets, and zero overlap under the new protocol. An independently collected Arabic corpus showed poor spam detection despite strong language identification. The learned fusion is an experiment and is excluded from production scoring. See DETECTION_BENCHMARK.md and FTE_TECHNICAL_SPEC.md.

## Reliability and release checks

- The PostgreSQL adapter serializes account mutations and token-version changes. Import now retains consent and pending account tokens, rejects conflicting input, and retries without overwriting existing PostgreSQL records.
- Isolated PostgreSQL 16, encrypted backup and recovery, production-mode HTTPS, desktop UI and unpacked extension checks passed. Production services and platform publishing still require the gates in RELEASE_BLOCKERS.md.
- The final workspace became read-only during release work. A writable recovery checkout preserves the branch, and an incremental Git bundle allows OpenCode to continue from d066353. The GitHub push is pending authorized installation access.

## Final verification

- 56 backend checks and 19 desktop checks pass in the recovered checkout.
- The Linux x64 AppImage and unpacked release both launched and scanned a test message. Both extension packages loaded in Chromium for Testing. Firefox did not initialize a browser profile in the recovered environment.
- A direct website fetch could not reach example.com from Cloud, and the analyzer returned its controlled error. Verify public fetching on the production network.
- The private preview contains the current branch bundle, six browser screenshots and unsigned Linux and extension packages. Importing the bundle into an independent checkout reproduced the branch tip.
- A clean root-level archive installed the production dependencies and imported the engine. A local provider stand-in received only the selected published question after consent. Live production state was not changed.
