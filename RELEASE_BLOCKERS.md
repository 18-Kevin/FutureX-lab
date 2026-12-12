# Release blockers

| Area | Verified state | Remaining gate |
| --- | --- | --- |
| GitHub | PR #6 remains open. GitHub verification for staging commit `2ca1878` passed backend checks and unsigned Windows, Linux and macOS builds. | Require the verification checks and reviewed merge after the production gates are met. |
| Public origin | The repository-root Render release `74538d0` passed live HTTPS, auth routes, CSRF, health and version checks. Vercel built the corrected redirect. | Keep the public alias in place until the controlled inbox check passes, then merge and verify the final production SHA. |
| Production storage and backups | Owner-authorized fresh Neon storage initialized successfully over certificate-verified TLS. A separate encrypted PostgreSQL restore rehearsal matched all 12 synthetic records. | A synthetic account and report survived a Render redeploy and were removed. Provider point-in-time restoration remains unverified. |
| Transactional email | The deployed Brevo HTTPS preflight confirmed the approved sender. Local fixture checks passed. | Confirm controlled inbox receipt of verification, sign-in alerts and reset mail and exercise both links. |
| Website fetch | Controlled coverage includes ordinary HTTPS redirects, validated address selection, partial pages and upstream errors. Direct Cloud probes to Example and IANA returned a controlled unreachable error. | Verify outbound HTTP, HTTPS and RDAP on the intended production network. |
| Threat intelligence | Safe Browsing consent and disabled-provider behavior were tested. | Verify the optional reputation key and responses on the intended host. |
| X Lab AI | Private follow-ups, English and Hindi guidance, browser offline fallback and provider timeouts passed locally. The provider receives only published guides after consent. | Built-in guidance is ready without provider configuration. Before enabling optional ordering, verify operator eligibility, a free quota and response behavior on staging. Conversation language adds no analyzer-model coverage. |
| Browser stores | Chrome and Edge packages build and load in Chromium for Testing. | Submit and verify listings, signing and reviews through the owner's store accounts. |
| Desktop releases | Linux Electron, unpacked packaging and x64 AppImage launch passed. Windows signature preflight and unsigned CI builds prepared. | Test the signed Windows installer, macOS build, notarization and signed update metadata. |
| GitHub Pages | Public documentation returned HTTP 200. Repository settings still report the legacy builder on `main:/docs` and an errored Pages status. The reviewed branch has a static source and manual workflow. | Confirm Pages source settings and publish once a reviewed revision reaches main. |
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
