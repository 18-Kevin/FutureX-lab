# Recovery guide

Operational recovery for FutureX Lab. Use it with
[`DEPLOYMENT.md`](DEPLOYMENT.md). Commands are examples; adapt paths and
provider tooling to the target host.

Backups are only useful if a restore has been tested. Record the date, source,
target, checksum and result of each test in the operator's runbook.

## 1. Objectives

| Item | Recommendation |
| --- | --- |
| Backup frequency | At least daily for the database; more often if usage is high |
| Retention | Keep daily, weekly and monthly copies off-host |
| Restore target | 1 hour (JSON) / provider snapshot time (PostgreSQL) after a confirmed incident |
| Verification | Monthly restore into an isolated environment |

The JSON store is single-instance. Do not point a recovery instance at the
live volume while the original process is still writing.

## 2. Lost or corrupted JSON database

Symptoms: `/api/health` reports `checks.storage.ok: false`, the process exits on
startup, or the log names a `.corrupt-<timestamp>` file.

1. Stop the service so it cannot overwrite the file.
2. Preserve the current file and any `.corrupt-*` copy before changing
   anything.
3. Choose the most recent backup whose SHA-256 and JSON structure validate.
4. Copy it to the configured `DATABASE_PATH` with the service stopped.
5. Start the service and check `/api/health`.
6. Sign in with a test account, run a scan, and compare a few recent records.
7. Record the backup timestamp used and the data gap.

Validate a candidate before restoring:

```sh
node -e "const fs=require('fs');const p=process.argv[1];const d=JSON.parse(fs.readFileSync(p,'utf8'));if(!Array.isArray(d.users)||!Array.isArray(d.analyses))throw new Error('invalid');console.log('users',d.users.length,'analyses',d.analyses.length)" path/to/backup.json
```

If no backup exists and the current file is unparseable, preserve it and start
a new empty store only with the owner's approval. Do not silently discard user
data.

## 3. Lost PostgreSQL database

1. Stop the service.
2. Restore the provider snapshot or `pg_dump` into a new database.
3. Point `DATABASE_URL` at the restored database, or promote the snapshot
   according to the provider's procedure.
4. Start the service and check `/api/health` (`storage: "postgres"`,
   `checks.storage.ok: true`).
5. Verify row counts and a few recent analyses before reopening traffic.
6. Keep the old database available read-only until the restore is confirmed.

Example restore into a scratch database:

```sh
createdb futurex_restore
pg_restore --exit-on-error --no-owner -d futurex_restore backup.dump
```

An encrypted PostgreSQL 16 backup was restored into a separate local database
and matched the original row count and record checksum. A Chromium session
authenticated against a restored copy in production mode over test HTTPS,
loaded account history and completed recovery.

Configure the provider’s snapshot schedule or run the encrypted backup script
daily from a host with a read-only `PGSERVICE` and the backup recipient’s public
OpenPGP key. Set `FUTUREX_BACKUP_DIR` to an existing off-host mounted directory
and `FUTUREX_BACKUP_RECIPIENT` to the full verified key fingerprint. Store the
private key separately. Use the receiving system’s retention and alerting.

```sh
bash backend/scripts/backup-postgres.sh
cd /path/to/verified-off-host-backups
sha256sum --check --strict futurex-postgres-YYYYMMDDTHHMMSS-ID.dump.gpg.sha256
set -o pipefail
gpg --decrypt futurex-postgres-YYYYMMDDTHHMMSS-ID.dump.gpg \
  | pg_restore --single-transaction --exit-on-error --no-owner -d futurex_restore
```

Treat an archive as ready once its companion `.sha256` file has been written
and verifies. Check the digest before decrypting into a fresh staging
database. A failed dump or encryption attempt leaves previously completed
archives available.

### Schedule encrypted backups on an operator-managed Linux host

The [systemd service](ops/systemd/futurex-postgres-backup.service) and
[timer](ops/systemd/futurex-postgres-backup.timer) run daily at 03:30 UTC with
up to 20 minutes of jitter and catch up after missed runs. Install the units
on a host with PostgreSQL client tools, GnuPG, a dedicated
`futurex-backup` account, the checkout at `/opt/futurex`, the recipient public
key in `/var/lib/futurex-backup-keys`, and an off-host mount at
`/var/lib/futurex-backups`. The service fails if that path is not a mount point.

Define `PGSERVICE`, `PGSERVICEFILE` and `FUTUREX_BACKUP_RECIPIENT` in the
protected `/etc/futurex/backup.env` file. Keep the connection secret in
operator-managed libpq configuration and the decryption key on a separate
recovery host. Confirm permissions and run the service once. Verify its
checksum and perform an isolated restore before enabling the timer.

The service checks the completed backup after writing it. A separate monitor
can run `bash backend/scripts/check-postgres-backup.sh` without the private
key. It checks freshness and the encrypted archive digest, and exits nonzero
on missing, stale or altered data. The default maximum age is 30 hours.
Set `FUTUREX_BACKUP_MAX_AGE_HOURS` to match the chosen schedule.

Check `systemctl list-timers futurex-postgres-backup.timer` and
`journalctl -u futurex-postgres-backup.service`. Alert when the job fails or
the off-host destination has no complete archive within the agreed recovery
window. Set retention in the receiving system. Production still requires an
approved destination, verified key and an operator-enabled schedule.

## 4. Lost or rotated `JWT_SECRET`

Rotating the secret invalidates session cookies signed with the old key.

1. Set the new secret in the host environment.
2. Restart the service.
3. Expect all users to sign in again. Extension tokens are stored hashed and
   remain valid for Bearer authentication; users can revoke and recreate them
   if needed.
4. Announce the sign-out if the service has active users.
5. Never commit the old or new secret.

If the secret leaked, treat it as a security incident: rotate immediately,
review admin audit logs, check for new admin addresses, and consider forcing
password resets for administrator accounts.

## 5. Lost administrator access

`ADMIN_EMAILS` bypasses the stored role field. To recover:

1. Set `ADMIN_EMAILS` to a controlled address.
2. Restart the service.
3. Register or sign in with that address.
4. Remove the temporary address after access is restored.

Do not promote an arbitrary user from the database by hand without recording
who approved it.

## 6. Email outage

Symptoms: users do not receive verification, reset or security messages.

1. Check `EMAIL_*` / `SMTP_*`, provider status and App Password validity.
2. Confirm the sender address is allowed by the provider.
3. In development, verification links may appear in the response only when
   email is not configured. Do not enable that behaviour in production.
4. Existing signed-in users can continue; new registrations and password
   resets are blocked until delivery works.
5. Record affected signups and resend after recovery if the provider supports
   it.

Real Gmail delivery has not been verified in this repository. Test with a
controlled mailbox before launch.

## 7. AI provider outage

AI explanations are optional. The deterministic verdict remains valid.

1. Check the provider status and key/quota.
2. Set `AI_PROVIDER=off` to stop retries if the outage is prolonged.
3. Do not change verdicts, scores or stored evidence during the outage.
4. Results created without AI are marked with an unavailable explanation where
   applicable.

## 8. Safe Browsing outage

Link reputation is optional and consent-gated. Local URL analysis still runs.

1. Check the API key, quota and Google status.
2. Remove the key from the environment to disable enrichment cleanly if needed.
3. Never downgrade a local high-risk verdict because the external service is
   unavailable.

## 9. Compromised extension or desktop token

1. The user revokes the token on `/extension` or the dashboard.
2. If a token may have been used maliciously, inspect account activity and
   security events.
3. Rotate `JWT_SECRET` only if session signatures are also believed
   compromised; extension tokens are hashed at rest and are not signed with the
   JWT secret.
4. Review extension/desktop sync history for unexpected saves.

## 10. Desktop installer rollback

1. Keep the previous signed or unsigned installer and its blockmap.
2. Uninstall the current version (user data is preserved; the NSIS
   configuration sets `deleteAppDataOnUninstall: false`).
3. Install the previous version and verify local scans, tray behaviour and
   account sync.
4. If a bad release wrote incompatible local settings, remove the app's
   user-data folder only with the user's consent and after exporting history.

Without a code-signing certificate, SmartScreen warnings are expected. Do not
describe an unsigned build as signed.

## 11. Accidental deletion versus backup restore

A user may delete an analysis or account and later ask for restoration.

- Deletion is immediate in the live store. Backups may still contain the data
  until they rotate out.
- Restoring an old backup can resurrect deleted records. Treat this as a
  privacy decision, not only a technical one.
- Follow the published retention policy and applicable law. Document the
  decision and do not restore an entire database solely to recover one record
  without owner approval.

## 12. Security incident checklist

- [ ] Stop the bleeding: rotate exposed keys/secrets, revoke tokens, disable a
      compromised integration.
- [ ] Preserve logs, database snapshots and relevant request metadata.
- [ ] Determine the affected accounts, data types and time window.
- [ ] Notify the owner and, where required, affected users and authorities.
- [ ] Patch the root cause and add a regression test.
- [ ] Restore from a verified backup if integrity is in doubt.
- [ ] Record the timeline, decisions and follow-up actions without copying
      secrets into the report.

Report vulnerabilities privately through the repository owner's GitHub
profile. Do not open a public issue containing exploitation details.

## 13. Recover the legacy Render JSON store

The service is currently on Free compute with an ephemeral filesystem.
Its production revision has an account export only. Account exports are
insufficient to restore password hashes, pending tokens or all users.
Render Free supplies neither shell access nor persistent-disk snapshots.
The service owner can request a supported read-consistent retrieval from
Render through an authenticated private channel while the original runtime
exists. A restart, deploy, plan change or replacement instance is an unsafe
way to try to access this file. [Render Free limits](https://render.com/docs/free#other-limitations) · [Render shell support](https://render.com/docs/ssh#compatible-service-types)

Once a complete export is available through the approved secure channel,
work in a private directory under a restricted operator account. Verify the
SHA-256 provided with the source and create an encrypted copy using the
verified recipient public key. Verify the ciphertext digest before
decrypting into an isolated recovery environment. Recheck the original
digest on the recovered JSON. Dry-run migration, import to a fresh database,
compare row data and counts for every collection, and verify that a second
import inserts no rows. Test authentication and history with a separate
synthetic account. Preserve the original snapshot and record exact restore
results before considering production writes or traffic changes.

## 14. Roll back a web release

Record the current Vercel alias deployment ID, Render deploy ID and Git commit
before cutover. Keep the encrypted source export, checksum, restore counts and
database migration record off host. Use Render and GitHub deployment logs and
the live verification workflow to locate any failing release.

- If the release has not passed the pre-cutover checks, keep the existing
  Vercel alias in place.
- If the alias is broken, roll it back to the recorded working Vercel
  deployment. Check the root and a synthetic verification link.
- If the Render application is broken, roll back to a recorded build compatible
  with the current database. Verify the deployed SHA, canonical HTTPS and
  account and analyzer journeys with an authorized test account.
- If the database itself is suspect, make a fresh encrypted copy and restore
  the retained backup into an isolated target. Reconcile writes the application
  accepted after the backup before approving a database switch. Do not point
  the service at an empty JSON file or use an old snapshot to undo a code-only
  release.
