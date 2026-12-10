# FutureX Lab — Trust Lens (Chrome / Edge)

Manifest V3 extension that runs the shared FutureX detection engine locally.
Link checks and selected-text checks need no account and send nothing. The
server is used only for optional, explicitly confirmed policy and website
checks, and for saving a result to the signed-in account.

## Build

From the repository root:

```sh
cd backend
npm install
npm run build:extension
```

Outputs:

- `extension/vendor/futurex-engine.js` — IIFE bundle of `shared/detection/`
- `dist/extension-chrome/` — unpacked Chrome build
- `dist/extension-edge/` — unpacked Edge build
- `dist/futurex-trust-lens-chrome-<version>.zip`
- `dist/futurex-trust-lens-edge-<version>.zip`

The version comes from `extension/manifest.json`.

## Load unpacked

1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Enable Developer mode.
3. Choose **Load unpacked** and select `dist/extension-chrome` or
   `dist/extension-edge`.

Offline checks work immediately. Create an extension token on the website
(`/extension`, signed in) to enable server checks and history sync.

## What stays local

- Current-tab link analysis (`CHECK_LINK_LOCAL`).
- Selected-text analysis (`ANALYZE_SELECTION_LOCAL`) from the context menu or
  the popup.
- Policy-link discovery on the page.

Server calls happen only after a confirmation: `CHECK_WEBSITE`,
`ANALYZE_SELECTION`, `SCAN_POLICY` and `ANALYZE_POLICY`. They use a Bearer
token and never include page content other than the confirmed URL/selection.

## Store submission materials

**Single purpose:** help a person check a suspicious message, link or policy
before acting on it, using a local detection engine and an optional server
check.

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| `storage` | Token, per-site preferences and prompt state, stored locally. |
| `contextMenus` | Adds the “Check selected text with FutureX (local)” menu item. |
| `notifications` | Optional completion notices; can be disabled. |
| `activeTab` | Reads the current tab only after the user clicks the extension. |
| `scripting` | Injects the confirmation panel and local policy scan after a user action. |
| Optional `http://*/*`, `https://*/*` | Registers the local policy scan on sites the user explicitly enables. Requested per site, never at install. |

**Remote code:** none. The detection engine is bundled at build time into
`vendor/futurex-engine.js`; the extension loads no remote scripts.

**Data disclosures:**

- No browsing history collection.
- Local checks send nothing.
- Server checks send only the URL or text the user confirms, plus the account
  token, and are stored in the user's analysis history when signed in.
- No sale or transfer of user data; no advertising.

**Claim boundaries (use in listing copy):**

- Advisory risk assessment, not proof or a guarantee.
- Scam model benchmark: English SMS collection, held-out precision 99.07%,
  recall 93.81%. Do not claim equivalent accuracy for other languages,
  phishing email, or website credibility.
- Policy analysis is deterministic clause matching, not legal advice.
- Content authenticity is not part of this extension.

## Review checklist

- [ ] `npm run build:extension` regenerates both packages and zips.
- [ ] Load unpacked; confirm the popup opens, offline link check returns a
      verdict, and selected-text check works with no token.
- [ ] Confirm server buttons are disabled without a token.
- [ ] Confirm policy prompts appear only on explicitly enabled sites.
- [ ] Update `manifest.json` version and regenerate before upload.
- [ ] Store listing uses only the claim boundaries above.

## Licence

Copyright (c) 2026 FutureX Lab. All rights reserved. This extension is
proprietary software; it is not open source. Each package includes
[`NOTICE.txt`](NOTICE.txt), and the repository root has the full
[`LICENSE`](../LICENSE), [`NOTICE`](../NOTICE),
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) and
[`TRADEMARKS.md`](../TRADEMARKS.md) documents.
