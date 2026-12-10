# Release blockers

| Area | Verified state | Gate |
| --- | --- | --- |
| Public origin | Vercel returned 404 for the current branch's same-origin auth API. The Render API returned 200. | Validate the shared-origin cutover and confirm consumer and callback compatibility. |
| Production storage | The running Render service reported JSON storage. | Confirm where production data lives and verify backup and rollback before any deploy or change in storage. |
| Transactional email | Transport is configured according to the public health check. End-to-end delivery is unverified. | Use an owner-approved test inbox to verify branded signup and password recovery. |
| Distribution | No signing identity or store approvals were supplied. | Verify signed Windows assets and Chrome and Edge submissions under the owner accounts. |
| Legal | Existing licensing is proprietary. | Owner and qualified legal review for formal claims and distribution. |
