# Licensing and IP audit

Date: 2026-12-10
Scope: repository, web service, Trust Lens extension, Windows desktop app,
model, dataset, assets and brand.
Status: **engineering audit complete; legal review pending.**

This document is an engineering record, not legal advice. Qualified counsel
must review the proprietary licence, trademark position and commercial terms
before launch. Repository visibility must not be changed without owner
approval.

## 1. Summary

| Component | Source / owner | Licence status | Action |
| --- | --- | --- | --- |
| Application code | Original FutureX Lab work | Proprietary, All Rights Reserved | `LICENSE`, `NOTICE` added |
| Detection engine and rules | Original FutureX Lab work | Proprietary | Headers and root notice |
| Scam model weights | Trained by FutureX Lab on UCI SMS Spam Collection | Project IP; dataset attribution required | `THIRD_PARTY_NOTICES.md` |
| UCI SMS Spam Collection | UCI / Almeida & Hidalgo | CC BY 4.0 | Attributed; dataset not redistributed |
| Backend dependencies | 106 production packages | MIT, ISC, BSD, Apache-2.0, MIT-0 | Inventory generated |
| Desktop dependencies | 16 production packages | MIT, ISC, Python-2.0, BlueOak-1.0.0 | Inventory generated |
| Electron / Chromium | Electron community / Chromium | MIT / BSD-style | Notices bundled by electron-builder |
| Extension runtime | Original FutureX Lab work | Proprietary | No third-party runtime deps |
| Fonts | Google Fonts (four families) | SIL OFL 1.1 | Attributed; served, not redistributed |
| Brand icons/logo | Original geometry in `scripts/generate-icons.ps1` | Project IP | Generated assets recorded |
| Stock photographs | Unsplash-style files in an earlier draft | Not shipped; removed | Deleted as unused |
| "FutureX Lab", "Trust Lens" | FutureX Lab | Unregistered common-law marks | Trademark policy added; search pending |

## 2. Dependency audit

Command:

```sh
node scripts/license-audit.mjs
```

Result: **PASS** for the production allowlist. Details are in
[`THIRD_PARTY_INVENTORY.md`](THIRD_PARTY_INVENTORY.md).

- Backend: 106 production packages. Direct dependencies are bcryptjs,
  cookie-parser, cors, dotenv, express, express-rate-limit, helmet,
  jsonwebtoken, nodemailer, pg and validator. All permissive.
- Desktop: 16 production packages rooted at electron-updater. All permissive.
- Development tools (esbuild, electron-builder, playwright-core, Electron
  development runtime) are excluded from the production inventory. They are
  not shipped in the installer. `npm audit --omit=dev` is clean; dev-only audit
  warnings remain and should be patched as tooling updates.
- No GPL, AGPL, LGPL, SSPL, Commons Clause or non-commercial runtime
  dependency was found. This is a review-aid result, not a legal opinion.
- Backend packages are served, not distributed, so MIT/BSD notice obligations
  are mainly satisfied by the repository notices. The desktop asar includes
  the dependency licence files produced by npm/electron-builder.
- Electron's `LICENSE.electron.txt` and `LICENSES.chromium.html` are included
  in the installed app by electron-builder. Do not remove them.

## 3. Model and dataset

- Dataset: UCI SMS Spam Collection, CC BY 4.0, DOI
  <https://doi.org/10.24432/C5CC84>. Attribution and modification notes are in
  `NOTICE` and `THIRD_PARTY_NOTICES.md`.
- The dataset is downloaded by `ml/train.mjs` and verified by SHA-256; it is
  git-ignored and not redistributed.
- Model: hashed unigram/bigram logistic regression with Platt calibration,
  trained by FutureX Lab. Weights and feature pipeline are project IP.
- Benchmark: English SMS only. This does not license or validate use on other
  languages, phishing email or website credibility.
- No third-party pre-trained model, tokenizer, embedding, synthetic-media
  classifier or watermark detector is bundled.

## 4. Assets and fonts

- Brand icons and logo mark are generated from project geometry in
  `scripts/generate-icons.ps1`. No stock imagery is used in the current UI.
- Five unused JPEGs with Unsplash-style filenames were present in
  `backend/public/assets/`. They were referenced nowhere in the application and
  were removed during this audit. This eliminates an unneeded attribution and
  provenance question. If an earlier public commit is reused, verify the
  Unsplash licence for those files or replace them.
- The web UI loads Bricolage Grotesque, Public Sans, IBM Plex Mono and
  Instrument Serif from Google Fonts under SIL OFL 1.1. Font files are not
  redistributed. Desktop and extension use system font fallbacks.
- Demo messages mention third-party brand names nominatively to illustrate
  scam patterns. No affiliation or endorsement is claimed.

## 5. Code notices

- `LICENSE`, `NOTICE`, `TRADEMARKS.md`, `THIRD_PARTY_NOTICES.md` and
  `CONTRIBUTING.md` added at the repository root.
- `CONTRIBUTING.md` requires a signed Contributor License Agreement before any
  contribution is accepted. The template is in
  [`CONTRIBUTOR-LICENSE-AGREEMENT.md`](CONTRIBUTOR-LICENSE-AGREEMENT.md).
- `shared/detection/index.mjs` and the desktop sources already carry
  "All rights reserved" headers. The extension's `background.js`, `popup.js`,
  `policy.js` and `selection.js` now carry the same notice; other historical
  backend files rely on the root licence and will gain headers when next
  edited.
- The extension build copies `extension/NOTICE.txt` into both store packages.
- `backend/package.json` now declares `UNLICENSED` and no longer describes the
  removed chat assistant.
- `desktop/package.json` declares `UNLICENSED` and ships `LICENSE.txt`,
  `NOTICE.txt` and `THIRD_PARTY_NOTICES.md` in the installer's `resources/`
  directory. Electron's own notices remain at the install root.

## 6. Risks and open items

| Risk | Severity | Mitigation / next step |
| --- | --- | --- |
| Detection logic is visible in the public repository | High for IP | Owner decision: make the repository private and distribute compiled clients; do not change visibility without approval. See `PRIVATE_REPOSITORY_CHECKLIST.md`. |
| "FutureX Lab" / "Trust Lens" may conflict with existing marks | Medium | Commission a trademark search and clearance before commercial launch. |
| No registered copyright or trademark | Medium | Registration is optional but useful; decide with counsel. |
| Legal terms are unreviewed | High | Counsel review of `LICENSE`, Terms, Privacy, AI disclaimer and acceptable-use terms. |
| Dependency licences change on upgrade | Medium | Re-run `scripts/license-audit.mjs` and review notices in CI before release. |
| Stock photos in earlier public commits | Low | They are unused and removed; review the Unsplash licence for historical copies if reused. |
| Public Git history and forks cannot be recalled | High if made private | Plan communications and enforcement; private visibility does not revoke prior copies. |
| Store listings need accurate claims | Medium | Keep extension/desktop copy within the published English SMS benchmark and capability boundaries. |
| No code-signing certificate | Medium | Acquire Authenticode certificate; SmartScreen warnings otherwise. |

## 7. Verification checklist

- [x] Root proprietary licence and All Rights Reserved notice.
- [x] Third-party notices for dependencies, dataset, fonts, Electron/Chromium.
- [x] Generated production dependency inventory with allowlist check.
- [x] Contributor ownership process and CLA template.
- [x] Trademark policy and nominative-use guidance.
- [x] Unused third-party photographs removed.
- [x] Package metadata declares `UNLICENSED`.
- [x] Private-repository checklist prepared; visibility unchanged.
- [ ] Owner approval and legal review.
- [ ] Trademark search and clearance.
- [ ] Final dependency and asset review at release time.

## 8. Sign-off

| Role | Name | Date | Decision |
| --- | --- | --- | --- |
| Repository owner |  |  |  |
| Legal counsel |  |  |  |

Do not mark this audit complete for commercial launch until the owner and
counsel have signed off.
