# Codex progress

## FAEG evidence calibration (2026-12-12)

- Benchmarked two partially pooled calibration arms after Public Beta launch.
  Structured risk had no benign calibration records in either channel.
  Evidence availability recovered one SMS alert relative to the pooled graph
  at the cost of one more false alarm. Calibration worsened on both English
  holdouts. FTE 3.1.1 remains the production engine.
  [Results and reproduction](DETECTION_BENCHMARK.md)

## Public Beta launch (2026-12-12)

- Merged the Codex and OpenCode release through PR #6 and corrected the Vercel
  root path through PR #10. The original URL serves FutureX Lab Public Beta
  2.2.0 and FTE 3.1.1 at commit `de098303f484`. The hosted combined build passed
  Chromium journeys and real Brevo email delivery to a synthetic inbox.
- Render deploys free from `main` after GitHub checks. Its root build uses
  Neon PostgreSQL with verified TLS. All platform checks and unsigned desktop
  builds passed. The release runbook records routing and rollback IDs.
- GitHub mapped Kevin's new local commits to `18-Kevin` using the account's
  noreply address. Existing commits and contributor credit were preserved.
  [Release and branch review](BETA_RELEASE.md)

## Independent review and staging verification (2026-12-12)

- Staging `fc76713` passed Chromium registration, session, five-workspace,
  FTE, X Lab AI, consent, saved reports and desktop/Trust Lens API checks.
  The production Render candidate remains `74538d0`. The public alias
  still awaits controlled inbox confirmation. An isolated rehearsal also
  proved that the prior beta data adapter reads a newer account and
  owned report during a code rollback.
- Integrated OpenCode's three commits in `codex/opencode-beta-integration`
  at `bb9da18`. Tightened attachment cleanup and guarded against stale
  feedback metadata surviving account deletion. Verification passed
  97 backend and 12 PostgreSQL checks. Keep product changes separate
  from the held first public release.
- An Arabic graph scored 98.66% grouped historical spam F1, but rated
  36 of 55 independent positive reports low. It remains experimental.
  Insufficient matched controls still prevent Hindi, Hinglish and German
  release claims. [Detection results](DETECTION_BENCHMARK.md)


## Hosted persistence and analyzer review (2026-12-12)

- A synthetic account and report survived two Render deployments on Neon.
  The second deployment removed the fixture and passed the live HTTPS origin
  checks. The Vercel alias is held for controlled inbox delivery.
- PostgreSQL writes now save the analysis and its activity in one transaction.
  Account deletion and report creation share the account-row lock. The probe
  was rehearsed with PostgreSQL 16 and exercised live on the candidate.
- Policy and terms evidence keeps comma-delimited exceptions in the quoted
  clause. Website analysis keeps the page findings when the optional
  registration lookup fails and interprets only exact HTML media types.
  Thirteen analyzer checks passed. [Live checkpoint](BETA_RELEASE.md)

## FAEG operating-point study (2026-12-12)

- Reproduced the original graph on the pinned corpora. Isolated the effect
  of the shipped corroboration rule at identical logits and cutoffs.
  Compared per-source false-alarm constraints and adaptive attenuation with
  independent calibration. Weak corroboration explains 11 of 11 extra
  SMS false alarms. Reducing them also reduced recall.
- Added CEAS08 as a pinned test-only historical spam holdout with campaign
  exclusion and protections against use in the publishing pipeline. Its
  source shift is severe. None of the results support replacing FTE 3.1.1.
  [Results and reproduction](DETECTION_BENCHMARK.md)


## Hosted Public Beta candidate (2026-12-12)

- Render adopted the existing API service in place on the free plan. The
  repository-root release `5d73614` passed database TLS, schema initialization,
  and approved Brevo sender startup checks. The old public Vercel alias is held.
- CI passed 81 backend, 12 PostgreSQL and four FAEG checks and all three unsigned
  desktop builds. Hosted browser acceptance passed on isolated staging.
  Live read-only probes and an encrypted 12-record restore rehearsal passed.
- The controlled inbox test and persistence across a Render redeploy are pending.
  Follow the prepared main-branch and alias steps once those checks pass.
  [Beta release checkpoint](BETA_RELEASE.md)

## Public Beta release preparation (2026-12-12)

- The owner authorized a clean production database and securely bound Neon in
  Render. The existing Render deployment initialized PostgreSQL with zero users
  and analyses. The reviewed Blueprint cleared the backend-only root. Render retained the prior
  instance when the candidate read the backend-side TLS flag through the Neon
  proxy. The revised preflight checks the client TLS socket directly.
- Prepared an in-place free Blueprint candidate plan, verified TLS and sender
  startup checks, a public release marker and owner email verification before
  administrator access. Follow the live delivery, persistence and routing gates
  in [Public Beta release](BETA_RELEASE.md).

## Verified staging release (2026-12-10)

- Render deploy `dep-dcdfkhu1egvs73a9uhh0` and the visible application
  version both attest to `2ca1878a4c0d40e66f479084080cf77f5a3a3f18`.
  The hosted Chromium smoke passed the complete synthetic test journey
  and cleaned up the test account. Staging email delivery is unconfigured.
- The matching GitHub run passed the platform checks and built Windows,
  Linux and macOS unsigned test installers plus both unpublished Trust
  Lens archives. Chrome and Edge packages separately loaded in Chrome for
  Testing and ran offline text and URL checks. The deployed bearer API
  passed with a test account. Branded Edge, signed installation and store
  distribution remain separate verification work.
- Vercel built the corrected repository root. Its protected preview
  returned a 303 to staging and preserved the synthetic verification
  query. The public production alias still returns 404 for sign-in.
  Production Render `d066353` remains in place and PR #6 is open.

[Staging](https://futurex-lab-staging.onrender.com/) · [Live version](https://futurex-lab-staging.onrender.com/api/version) · [Builds and verification](https://github.com/18-Kevin/FutureX-lab/actions/runs/48625896345)

## Adaptive evidence graph experiment (2026-12-10)

- Built a working offline graph with per-channel learned readouts, typed
  evidence relations, score contributions, grouped splits and separate
  calibration and decision folds. Four graph checks passed. Held-out
  recall improved while false alarms rose and F1 decreased against
  FTE 3.1.1. The graph halved coefficient-table memory and had similar
  observed latency. FTE 3.1.1 remains active in the app.
- The benchmark records five baselines and ablations on grouped and
  source-held-out data. The test sources were used in earlier FTE work.
  There is no positive and benign validation for Hindi, Hinglish, German
  or Arabic here. The prospective validation gate remains open.
  [Method](ml/faeg/README.md) · [Benchmark](DETECTION_BENCHMARK.md)

## Website analysis resource limits (2026-12-10)

- Applied the existing fetch deadline to DNS resolution on each hop. A slow
  lookup returns a controlled error before a network connection is opened.
- Fixed completeness reporting when the body uses exactly the configured byte
  limit. Larger responses are still truncated. The backend suite passed 79
  checks, including independent regressions for both cases.
- The staged release `6e9394becb25ac6d3eab66db9c4f7a410c05a4fb` passed the
  entire public browser smoke. An isolated encrypted JSON fixture restored
  correctly across 12 collections and the fresh PostgreSQL integration suite
  passed 12 checks. Both runtime dependency audits found zero known issues.


## Hosted staging and production recovery (2026-12-10)

- Recovered a writable checkout at `49c2cd3`. Corrected the linked Vercel
  project's missing `website` root to the repository root with a static
  redirect output. Vercel preview `dpl_77ijoaBBuEcMAxuxHLobiy7VqsAK` was READY
  for `f7af6c3`. It is protected by Vercel Authentication.
- Created a free, isolated Render staging service from the repository
  root. Public HTTPS presentation, API metadata and deployed commit matched
  on `f7af6c30f1dce0f4e282229c8adba97c154587d6`. Chromium passed the
  redesigned homepage, cookie preferences, registration, sign-in, persistent
  session, five tools, SMS and email, saved reports, X Lab AI, desktop and
  Trust Lens API contract and 1440/768/390 px checks. The test account was
  deleted. Real transactional mail remains unconfigured on staging.
- Confirmed the live Render deployment runs `d066353` on a Free service
  with JSON storage. The provider documents lack of shell, one-off jobs
  and persistent-disk snapshots on Free. Inspected the exact live source
  and found no complete server-side export route. An authenticated account
  export omits the rest of the store. The owner confirmed there is no
  copy available. Production and PR #6 remain in place while recovery is
  evaluated through an authorized provider channel.
- Hardened the verified JSON backup command to publish a private,
  byte-for-byte snapshot without overwriting existing copies. Tested an
  encrypted synthetic JSON snapshot, checksum, exact restore of all 12
  collections into isolated PostgreSQL and idempotent reimport. The backend
  suite passed 77 checks. The staging revision passed the GitHub platform
  checks and all three unsigned platform builds.
- Added a post-merge live verifier that waits for the expected Git SHA
  and checks PostgreSQL, HTTPS authentication and the Vercel alias.
  Prepared the root-level Render production settings and documented a
  rollback that preserves writes after cutover. The live verification
  workflow remains inactive until a safe release reaches `main`.

[Hosted staging](https://futurex-lab-staging.onrender.com/) · [GitHub verification](https://github.com/18-Kevin/FutureX-lab/actions/runs/48622401297)

## Release preparation and handover (2026-12-10)

- Verified 76 backend checks, 12 isolated PostgreSQL 16 integration checks, 17 desktop checks, Chrome and Edge packaging, and the production dependency license inventory.
- Added a daily backup timer for an operator-managed Linux host, with a required off-host mount. PostgreSQL backup archives now have portable checksum sidecars. The encrypted-backup test validates decryption and checksums and ensures a failed dump does not publish a new archive. The scheduler's read-only monitor reports missing, stale or altered archives. The scheduler units passed static verification. A real PostgreSQL 16 custom dump was encrypted, checked, restored into a new local database and matched all three synthetic records. A clean repository-root export booted with production dependencies and loaded FTE 3.1.1.
- Updated the current development status and handover. Added a technical disclosure for qualified IP review with the evidence-fusion design, experiments and offline distribution boundaries. The latest release blockers distinguish verified local work from live actions requiring the operator's storage, sender, provider or signing setup.

## Policy URLs and FTE 3.1.1 (2026-12-10)

- Privacy and terms workspaces accept fetched HTML, XHTML and plain text again. The previous source check contained a literal control character in the media-type condition. Introduced a shared policy-source reader with exact media-type matching. Plain text retains literal markup. Twelve targeted analyzer and assistant checks passed.
- The floating assistant confirms a browser session before accepting questions. Built-in guides still work offline after confirmation in the tab.
- Reduced the in-memory lookup table allocation from 256 KiB to 128 KiB per channel using an exact fixed-point representation. Both FTE versions agreed across 36,275 corpus rows, with only the engine version field differing. The published runtime replay reports corpus counts, timing and German, Hindi and Arabic limitations separately. Thresholds, models and calibration are unchanged.

## Account entry and production recheck (2026-12-10)

- Continued from `55f0084`. A read-only HTTPS check found that the live Vercel sign-in, registration and authentication API routes returned 404. Render returned 404 for the dedicated account pages and 200 for verification, password reset, the authentication API and health. Health still reported JSON storage and omitted the canonical origin. A configured-mail flag does not verify delivery.
- The browser now confirms the account API response and the resulting browser session before redirecting after sign-in. Registration stays confirmed if account creation succeeded but the new session cannot be verified, with a sign-in path back to the intended tool. Verification and password recovery reject unrelated success pages.
- Five Chromium tests and three production-mode HTTPS tests passed. They include a static fallback response, a session that failed to persist, and real registration, recovery and email verification against an isolated provider fixture. Live production and account data were untouched.

## X Lab AI cybersecurity assistant (2026-12-10)

- Continued from `068cdfc`. Added typed questions, relevant follow-ups, numbered report citations and tool recommendations to the floating panel. The five retained analyzers supply the original findings and verdict. English and Hindi guide answers are supported, while source excerpts retain their original language. Conversation language does not change the coverage of any analyzer.
- Questions about saved reports run on FutureX. Each turn checks ownership again, and a short-lived context is bound to the signed-in session and report. The context carries evidence references and guide selection. The transcript stays in tab memory and clears on navigation, inactivity or request. Built-in general questions are interpreted in the browser and continue working on an already-loaded page when offline.
- Reviewed the documented free options. Groq publishes limits for `openai/gpt-oss-20b`; its operator and data terms still apply. Ollama can run on equipment already operated by the project, where latency and capacity depend on that host. Gemini's API terms restrict age and use in applications directed toward minors. OpenRouter adds another routing layer with free-model quotas. No provider account, credit, subscription or model download was added. [Groq rate limits](https://console.groq.com/docs/rate-limits) · [Groq data controls](https://console.groq.com/docs/your-data) · [Ollama](https://ollama.com/library/qwen2.5:3b) · [Gemini terms](https://ai.google.dev/gemini-api/terms) · [OpenRouter limits](https://openrouter.ai/docs/api/reference/limits)
- Defaults to built-in guidance. An opted-in published guide sends its question and vetted tips. A provider may reorder secondary tips by returning a validated choice. An optional Groq-to-Ollama fallback shares a bounded deadline, and invalid output, quota limits and timeouts return the original guide. Private report content, typed questions and account data never enter that request.
- Exercised five retained report types, missing clauses, follow-up references, hostile instructions, bilingual answers, CSRF, cross-account access, report deletion, provider input and output limits, and provider timeout. Inspected the floating panel in Chromium at 1440, 768 and 390 pixels and verified built-in guidance with the browser offline. Passed 73 backend and 17 desktop checks and the dependency-license audit. On localhost, 24 authenticated report turns measured 9.7 ms median and 35.1 ms p95. Live provider calls and production were outside this pass.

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
