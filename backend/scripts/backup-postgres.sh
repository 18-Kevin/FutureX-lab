#!/usr/bin/env bash
# Use a read-only PostgreSQL service or a libpq connection configured in the environment.
set -euo pipefail
umask 077

: "${FUTUREX_BACKUP_DIR:?Set an existing backup destination directory}"
: "${FUTUREX_BACKUP_RECIPIENT:?Set the operator-verified OpenPGP recipient fingerprint}"
if [[ ! -d "$FUTUREX_BACKUP_DIR" || ! "$FUTUREX_BACKUP_RECIPIENT" =~ ^[0-9A-Fa-f]{40,64}$ ]]; then
  printf '%s\n' 'Use an existing destination and the full recipient fingerprint.' >&2
  exit 1
fi

timestamp=$(date -u +%Y%m%dT%H%M%S)
temporary=$(mktemp "$FUTUREX_BACKUP_DIR/.futurex-XXXXXX")
checksum_temporary="$temporary.sha256"
trap 'rm -f -- "$temporary" "$checksum_temporary"' EXIT
archive="$FUTUREX_BACKUP_DIR/futurex-postgres-$timestamp-${temporary##*-}.dump.gpg"

pg_dump --format=custom --no-owner --no-acl |
  gpg --batch --yes --trust-model always --encrypt --recipient "$FUTUREX_BACKUP_RECIPIENT" --output "$temporary"
checksum=$(sha256sum < "$temporary")
printf '%s  %s\n' "${checksum%% *}" "${archive##*/}" > "$checksum_temporary"
mv -- "$temporary" "$archive"
mv -- "$checksum_temporary" "$archive.sha256"
printf '%s  %s\n' "${checksum%% *}" "$archive"
