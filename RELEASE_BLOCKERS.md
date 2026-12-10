# Release blockers

| Area | Verified state | Remaining gate |
| --- | --- | --- |
| GitHub | The Cloud push and the GitHub connector both returned HTTP 403. The local branch and incremental handoff bundle hold the commits. | Allow the installation to write to the repository before retrying the branch push. |
| Public origin | Vercel returned HTTP 404 on the same-origin auth route. Render answered the API and reported JSON storage. Test HTTPS on an isolated restored PostgreSQL copy passed. | Verify the live data location and snapshot. Test the real HTTPS Express origin before moving account traffic or callbacks. |
| Production storage and backups | PostgreSQL 16 integration passed. Repeated import preserved records and encrypted backup restore matched the source checksum. | Configure and verify durable production storage, backup destination, recipient key, schedule, monitoring and rollback. |
| Transactional email | Configured according to the Render health response. The local app uses the FutureX sender address when valid credentials are configured. | Verify Gmail SMTP delivery and recovery links using an owner-controlled inbox. |
| Website fetch | The workspace and submission path loaded. A public example.com scan returned 422 in Cloud, where direct HTTPS to that host also failed. | Verify direct website fetching from the intended production network. |
| Threat intelligence and AI | Safe Browsing consent and disabled-provider behavior were tested. A local stand-in verified that the assistant sends only a consented general question to the configured provider. | Verify real provider keys and responses on the intended host. |
| Browser stores | Chrome and Edge packages build and load in Chromium for Testing. | Submit and verify listings, signing and reviews through the owner's store accounts. |
| Desktop releases | Linux Electron, unpacked packaging and x64 AppImage launch passed. Windows signature preflight and unsigned CI builds prepared. | Test the signed Windows installer, macOS build, notarization and signed update metadata. |
| GitHub Pages | Existing public documentation returned HTTP 200. A dedicated static source and manual workflow are prepared. | Confirm Pages source settings and publish once a reviewed revision reaches main. |
| Detection | Grouped English SMS experiment and independent Arabic evaluation are recorded. | Commission independent contemporary English, Hindi and German validation. Keep Arabic unsupported for production-grade spam detection pending better results. |
| Legal and visibility | Licensing and third-party notices retained, and processing documentation updated. | Get qualified IP and privacy review. Repository visibility requires owner approval. |
