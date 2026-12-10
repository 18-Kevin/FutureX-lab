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
