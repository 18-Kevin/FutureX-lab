# Release blockers

| Area | Verified state | Remaining gate |
| --- | --- | --- |
| GitHub | PRs #6 and #10 are merged. Verification passed for `de098303f484`, including PostgreSQL and all three unsigned desktop builds. | Keep reviews and CI in the release workflow. |
| Public origin | Vercel's original URL serves the Public Beta through the canonical HTTPS Render origin. The root, legacy routes, health and version checks passed. | Verify live routing and the exact revision after each release. |
| Production storage and backups | Neon uses certificate-verified TLS. A synthetic account and report survived a Render redeploy. An encrypted PostgreSQL restore rehearsal matched all 12 synthetic records. | Exercise Neon point-in-time restore in isolation and provision off-host encrypted backups. |
| Transactional email | Verification, sign-in alerts and password recovery arrived through Brevo in a controlled synthetic inbox. Both emailed links completed their journeys. | Continue checking inbox delivery after sender or routing changes. |
| Founder administration | Founder Command Center and feedback triage passed Chromium and API tests with a verified administrator fixture. Hosted normal accounts were denied access. | Configure a verified founder address in `ADMIN_EMAILS` through Render before enabling owner access. |
| Website fetch | Controlled coverage includes ordinary HTTPS redirects, validated address selection, partial pages and upstream errors. Direct Cloud probes to Example and IANA returned a controlled unreachable error. | Verify outbound HTTP, HTTPS and RDAP on the intended production network. |
| Threat intelligence | Safe Browsing consent and disabled-provider behavior were tested. | Verify the optional reputation key and responses on the intended host. |
| X Lab AI | Private follow-ups, English and Hindi guidance, browser offline fallback and provider timeouts passed locally. The provider receives only published guides after consent. | Built-in guidance is ready without provider configuration. Before enabling optional ordering, verify operator eligibility, a free quota and response behavior on staging. Conversation language adds no analyzer-model coverage. |
| Browser stores | Chrome and Edge packages build and load in Chromium for Testing. | Submit and verify listings, signing and reviews through the owner's store accounts. |
| Desktop releases | Linux Electron, unpacked packaging and x64 AppImage launch passed. Windows signature preflight and unsigned CI builds prepared. | Test the signed Windows installer, macOS build, notarization and signed update metadata. |
| GitHub Pages | The legacy Pages build from `main` succeeded after the release merge. | Keep the documentation site separate from the application release. |
| Detection | English SMS and email channel models cleared the recorded campaign separation, false-alarm and reassurance gates. English private-inbox email evaluation is limited to 47 messages. Unsupported detected languages use rules only. The runtime replay recorded cases where tagged Hindi and German text routed to English. | Obtain independently collected contemporary benign SMS, increase private-inbox email coverage and verify calibration on additional sources. Validate Hindi and Hinglish first, then German and Arabic on distinct benign and malicious cohorts before enabling learned verdicts. FAEG source holdouts showed more false alarms than FTE 3.1.1 and do not justify replacement. |
| Public file provenance | Unsupported authenticity scores were retired. The optional maintainer CLI verified embedded C2PA claims for signed JPEG and MP4 fixtures and rejected tampering and untrusted signatures. | A public file verifier requires a maintained trust list, a revocation policy and isolated parsing. |
| Legal and visibility | Licensing and third-party notices retained, and processing documentation updated. | Get qualified IP and privacy review of the technical disclosure and terms. Repository visibility requires owner approval. |

## Staging access

The isolated application is available at
https://futurex-lab-staging.onrender.com/. Use synthetic accounts and
sample reports only. The Free runtime has ephemeral storage. Confirm the
live build with `/api/version` before running the browser smoke. Real
verification and recovery email are pending an approved sender, controlled
inbox and secure key configured on staging.
