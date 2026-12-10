# FutureX product and evidence audit

## Hosted release and recovery audit

The isolated Render deployment passed Chromium checks for account controls,
cookie preferences, FTE 3.1.1, the five retained tools, saved reports and
X Lab AI. Website analysis reached the public staging privacy page from Render.
The fetch deadline now covers DNS lookup before and after redirects.
The byte-limit check distinguishes an exact-size response from a
truncated one. Both fixes have controlled regression tests.
The desktop and Trust Lens bearer contract passed on staging. Full signed
installation, notarization and Chrome and Edge storefront distribution remain
separate checks. The test used synthetic data. There is no supported live
database export route on the existing production Render plan.
[Staging](https://futurex-lab-staging.onrender.com/) · [Release blockers](RELEASE_BLOCKERS.md)


Reviewed `9799020` across public navigation, tool workspaces, the analysis and account APIs, desktop IPC, and the Trust Lens popup, service worker and page scripts.

| Surface | Functions reviewed | Disposition |
| --- | --- | --- |
| Website | Five-section product story, workspace catalog, message and phishing scans, link and website checks, privacy and terms, separate platform analyzer, text and media analysis | Retained the product story, catalog and five dedicated security workspaces. Retired the duplicate platform and authenticity analyzers. |
| Account and operator | Registration, verification, sign-in, recovery, cookies and consent, security events, history, deletion, export, feedback, support, token management and admin | Kept the controls and data contracts. Archived reports still load through the ownership-checked history API and export. |
| X Lab AI | Owned-report explanations, topic guide, optional provider, separate automatic report rewriting | Retained the floating assistant. External AI receives only an explicitly selected general question. Automatic analysis rewriting and source excerpts sent to the provider were removed. |
| Desktop | Offline message, email, URL, writing style, files, clipboard, tray, preferences, account token, sync, history and update checks | Kept the cybersecurity and account workflows. Removed writing-style and file tools from the interface, IPC and bundling. |
| Trust Lens | Link and selected-text checks, policy discovery, background policy banners, website reports, token and site settings, notifications | Kept user-initiated checks. Policy discovery now routes Privacy and Terms to their corresponding analyzers. Removed background banners and unregisters older banner scripts on upgrade. |

The archived analyzer POST routes return HTTP 410 after authentication. The old provenance workspace redirects to the dashboard. Storage schemas and existing reports are unchanged. Archived authenticity details are marked as historical and X Lab AI identifies archived reports rather than reissuing their old summary.

## Authenticity controls

The audit generated a 2×2 PNG and a two-frame MP4 locally. The image variants used identical pixel data. The video variant copied the encoded video and changed only the container comment. The same author prepared a plain memo and a phrase-heavy formal memo.

| Old check | Controlled result at `9799020` |
| --- | --- |
| Text style | The human-authored memos received concern scores of 60 and 62. Style descriptors did not establish who wrote either text. |
| Image | The clean PNG scored 56. A camera-name tag moved it to 22. An arbitrary `parameters` tag moved it to 90. A plain `content credentials` comment also scored 90 without a signed claim. |
| Video | Copying the same encoded frames into a container with a tool-name comment moved the score from 50 to 84. The altered metadata received high confidence. |

These paired controls falsify the use of those scores as provenance evidence. They do not estimate classifier accuracy on a larger population. The public text, document, image and video workflows were retired. The desktop bundle and extension exports exclude their implementations.

## Cryptographic provenance

For maintainers with a trusted signer chain, the optional verifier delegates parsing and validation to the official `c2patool` 0.29.0 release. Obtain an approved public trust-anchor PEM independently of the asset. The tool requires an embedded active claim, a valid signature, a trusted signing credential, positive cryptographic asset binding and no reported validation failure. Remote manifest discovery, network access and live revocation checks are disabled. The result says whether the signed claim is bound to the asset under those trust anchors. It says nothing about the accuracy of the signer’s assertions, the identity of the author or whether AI assisted with the content.

```sh
node scripts/verify-content-credentials.mjs /path/to/c2patool /path/to/asset /path/to/trusted-roots.pem
```

Verified the upstream signed JPEG and an internally generated MP4 signed with the upstream **test** certificates. The control rejected an unsigned JPEG, an unsigned PNG with a credential marker, an unsigned MP4 with a tool-name comment, a modified signed JPEG, the signed JPEG with an unrelated root, and the upstream MP4 when an ingredient signing credential was untrusted. The CLI is an offline maintainer capability. It is outside the website, desktop and Trust Lens runtime and introduces no runtime dependencies. A public verifier would need an approved and maintained trust list, a revocation policy and hostile-file isolation. [Official CLI and sample material](https://github.com/contentauth/c2patool/releases/tag/v0.29.0) · [C2PA validation specification](https://spec.c2pa.org/specifications/specifications/2.3/specs/C2PA_Specification.html)

## Retained analyzer checks

| Check | Observed result |
| --- | --- |
| Privacy clause fixtures | Six labeled affirmative or negative checks. False matches fell from one to zero and misses from one to zero. |
| Terms clause fixtures | Eight labeled checks. False matches fell from four to zero and misses from one to zero. |
| Website evidence | Controlled responses verified redirects, headers, page availability, non-HTTP link exclusion, and bounded evidence on partial responses. Website output no longer infers a trust grade from a successful response, TLS, domain age or the presence of links. |
| Message and link | Backend, desktop and extension retain the shared verdict, evidence and uncertainty contract. A pasted authentication-pass claim earns zero protective credit. |
| X Lab AI and storage | Account ownership, provider fallback and reporting on archived results are covered by integration tests. A seeded legacy report remained readable before and after requests to the retired analyzer endpoints. |

Policy checks search operative clause wording, handle common negations, and quote the matching excerpt. They use a limited-evidence result where appropriate. The small labeled sentence checks are regressions, so the results do not establish legal accuracy on a representative corpus. In a warmed Node run, p95 was about 4.75 ms for privacy text, 1.06 ms for terms and 0.21 ms for the in-process website fixture, excluding network traffic. Direct outbound probes from the managed runtime to `example.com` and IANA both returned a controlled unreachable error. Verify actual website fetching and RDAP in the intended deployment network. Replaying the released engine on 345 SMS study messages and 47 private-inbox emails preserved the reported high alerts, false alarms and malicious low counts. Local detection models still have the validation boundaries described in the [detection benchmark](DETECTION_BENCHMARK.md).
