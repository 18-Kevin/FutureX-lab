# Codex progress

## Visual identity and user experience (2026-12-10)

- Continued from `caad98a`. Reviewed Aladdin's product story, Devpost's Trust Guard submission and TrustGuard AI's public homepage. Its specified careers URL returned 404.
- Introduced the FXL mark and a compact original prism illustration. Bundled Manrope and removed browser requests to the legacy font provider. Reworked the five introductory homepage sections with interactive examples and scroll reveals. Kept the separate tool catalog, dedicated workspaces and floating X Lab AI.
- Rebuilt sign-in and registration layouts with mobile-first form ordering, focusable errors and pending states. Balanced the cookie choices and made customization a keyboard-accessible dialog. Added dashboard and admin section navigation and kept sign-out available at phone widths.
- Put verdicts, practical actions and observed evidence ahead of risk indexes. Flagged limited coverage with neutral indicators and placed diagnostic scores in disclosures. Updated the offline-first desktop and Trust Lens interfaces and the transactional email templates. FTE 3.1, account security, consent storage and saved report data remain compatible.
- Captured and inspected Chromium screenshots at 1440, 768 and 390 pixels. Fixed hero overflow on tablet, wrapping in the mobile administrator audit trail and the dashboard grid at 320 pixels. Also captured the Electron renderer, the unpacked Trust Lens popup and verification and reset messages from a local mail fixture.
- Passed 68 backend checks, including Chromium accessibility, responsive layout and authentication journeys. Passed 17 desktop checks, Chrome and Edge extension builds, an unpacked Chromium extension smoke check and the dependency-license audit.
- No paid services or production changes. Email rendering and authentication were verified against a local mail fixture. Live inbox delivery and platform-store release were outside this design pass.

## Account reliability

- Working branch: `codex/futurex-product`, based on `d066353`.
- Local Express baseline: 52 backend checks passed after auth changes.
- Recovery regression covers concurrent signup, email verification, single-use password reset, and invalidation of an earlier session. Integration suite: 11 passing.
- The previous Vercel URL returned 404 for the new same-origin authentication API. Render returned 200 for the API and reported JSON storage. Verify the production storage snapshot and ownership before redirecting traffic.
- The homepage, dedicated account pages and six workspaces are implemented. Chromium verified account navigation, cookie rejection, saved report explanations and analysis at widths of 1440, 768 and 390 pixels.

## Product experience

The first five sections introduce the brand, problem, engine, product ecosystem and privacy choices. The sixth links to workspaces. The message and link scanner, policy and terms analyzers, website credibility check and provenance view each have their own authenticated URL. The former app-policy workflow remains compatible through its API for existing clients and saved history. The public interface no longer offers news, alternate scanner tabs or the app-policy selector.

X Lab AI explains an owned saved report using its evidence and provides built-in defensive security guidance. For general topics, it can request an AI answer after separate consent. Only the selected published question goes to the provider. In-browser reports stay on FutureX, and the assistant cannot write or change a verdict.

## Cybersecurity product audit

- Continued from `9799020`. Retired writing-style, image, video, document and duplicate platform assessments across web and desktop. Existing reports remain accessible through account history.
- Retained the homepage story, workspace catalog, five security workspaces, account controls and floating X Lab AI. Removed automatic AI report rewriting. Trust Lens now opens the correct policy analyzer on demand and removes older background banners on upgrade.
- Replaced policy and website grades with source evidence and coverage. Policy contrast tests recorded two fewer misses and five fewer false matches. Pasted sender-pass claims now receive zero protective weight.
- Verified 66 backend and 17 desktop checks, both extension builds, an offline unpacked smoke test for each package and the runtime license inventory.
- Independently tested the official C2PA verifier on signed images and video, unsigned files, tampering and trust failures. The local maintainer workflow is separate from public tools. [Product audit](PRODUCT_AUDIT.md)

## FutureX Trust Engine 3.1

- Continued from `922dffc` with separate offline English SMS and email model artifacts. Removed both historical lexical models from the shipped engine. The web and desktop expose a message-type selector for body-only email.
- Campaign-separated IMC recall rose from 29.68% to 91.56%. Labeled reports rated low fell from 1,576 to 12. The English study set achieved 90.84% F1 with nine false alarms in 205 benign controls. Private-inbox email achieved 57.14% F1 with two false alarms in 29 ham and no low verdicts.
- All 65 backend and 19 desktop checks passed. Both browser extension packages built, and the desktop and extension bundles exclude historical weights.
- Hindi, German, Arabic and recognized mixed-language inputs have rules-only coverage. The benchmark records a research-only semantic transfer comparison and the all-uncertain independent Arabic replay. [Benchmark](DETECTION_BENCHMARK.md)

## FutureX Trust Engine 3.0

- Continued from `5c8be95`. Compared four offline fusion architectures using grouped out-of-fold lexical predictions. Boosted stumps had the lowest validation log loss. Context features and the experimental results are documented.
- High-risk F1 rose from 88.89% to 92.86% in the matched grouped English replay, with zero high-risk false positives in 676 ham messages. The shipped automatic path reached 94.12% on the same set and uses historical weights in its fallback.
- Shipped auto high-risk recall rose from 7.20% to 32.54% on 14,869 independent reported smishing templates. The corpus lacks benign controls. The independent English email run preserved all 191 verdicts and exposed weak absolute email detection.
- All 64 backend and 19 desktop checks passed, including Chromium and Electron. Chrome and Edge extension packages built successfully.
- A regression guard preserves the low band for weak uncorroborated language. A conflicting high-severity warning can yield uncertainty. The web, desktop and extension share the offline engine. See [technical specification](FTE_TECHNICAL_SPEC.md) and [benchmark](DETECTION_BENCHMARK.md).

## Reliability and release checks

- The PostgreSQL adapter serializes account mutations and token-version changes. Import now retains consent and pending account tokens, rejects conflicting input, and retries without overwriting existing PostgreSQL records.
- Isolated PostgreSQL 16, encrypted backup and recovery, production-mode HTTPS, desktop UI and unpacked extension checks passed. Production services and platform publishing still require the gates in RELEASE_BLOCKERS.md.
- The final workspace became read-only during release work. A writable recovery checkout preserves the branch, and an incremental Git bundle allows OpenCode to continue from d066353. The GitHub installation was authorized and the recovered branch was pushed.

## Final verification

- 56 backend checks and 19 desktop checks pass in the recovered checkout.
- The Linux x64 AppImage and unpacked release both launched and scanned a test message. Both extension packages loaded in Chromium for Testing. Firefox did not initialize a browser profile in the recovered environment.
- A direct website fetch could not reach example.com from Cloud, and the analyzer returned its controlled error. Verify public fetching on the production network.
- The private preview contains the current branch bundle, six browser screenshots and unsigned Linux and extension packages. Importing the bundle into an independent checkout reproduced the branch tip.
- A clean root-level archive installed the production dependencies and imported the engine. A local provider stand-in received only the selected published question after consent. Live production state was not changed.


## Production authentication follow-up (2026-12-10)

- Continued the verified remote branch at `70d80e7` in the writable recovery checkout. The previous workspace remains read-only.
- The production Vercel deployment serves an older static frontend from `d0f0b50`. Its auth, verification and recovery URLs returned 404. The free Render service runs the older Express revision `d066353`, reports JSON storage, and advertises the Vercel origin in CORS. The old mail link builder uses that same frontend setting. Render Free also blocks the Gmail SMTP ports.
- Added one validated HTTPS browser origin, a Vercel 303 legacy alias, an HTTPS transactional mail transport, and operator preflight checks. The server preserves a usable link when a replacement email fails, sends one message for concurrent recovery requests, and refuses to initialize missing production JSON data.
- Added regression coverage for production HTTPS cookies, session persistence across restart, single-use recovery, alias path and query preservation, failed resends, concurrent recovery requests and the explicit verification interaction in Chromium.
- Targeted checks passed on both JSON and PostgreSQL 16 (12 integration checks each), production-mode HTTPS with a local mail provider (3 checks), Chromium (2 checks), and deployment and page tests. The live read-only preflight confirmed the existing origin mismatch.
- Production configuration, aliases and accounts were left untouched. The release procedure requires a verified live backup and a real mail delivery test. See [RELEASE_BLOCKERS.md](RELEASE_BLOCKERS.md) and [DEPLOYMENT.md](DEPLOYMENT.md).
