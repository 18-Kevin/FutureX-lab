#!/usr/bin/env bash
# Verify the newest encrypted backup without needing the private key.
set -euo pipefail
export LC_ALL=C
: "${FUTUREX_BACKUP_DIR:?Set the backup destination directory}"
max_age_hours=${FUTUREX_BACKUP_MAX_AGE_HOURS:-30}
if [[ ! -d "$FUTUREX_BACKUP_DIR" || ! "$max_age_hours" =~ ^[1-9][0-9]{0,3}$ ]]; then
  printf '%s\n' 'Use an existing backup directory and a positive whole number of hours.' >&2
  exit 1
fi

shopt -s nullglob
markers=("$FUTUREX_BACKUP_DIR"/futurex-postgres-*.dump.gpg.sha256)
if [[ ${#markers[@]} -eq 0 ]]; then
  printf '%s\n' 'No completed PostgreSQL backup was found.' >&2
  exit 1
fi

marker=${markers[-1]}
archive=${marker%.sha256}
if [[ ! -f "$marker" || -L "$marker" || ! -f "$archive" || -L "$archive" ]] ||
  ! read -r checksum filename extra < "$marker" ||
  [[ ! "$checksum" =~ ^[0-9a-f]{64}$ || "$filename" != "${archive##*/}" || -n "$extra" ]]; then
  printf '%s\n' 'The latest backup is missing or has an invalid checksum record.' >&2
  exit 1
fi

now=$(date +%s)
modified=$(stat -c %Y -- "$archive")
age=$((now - modified))
if (( age < 0 || age > max_age_hours * 3600 )); then
  printf '%s\n' 'The latest backup is outside the configured freshness window.' >&2
  exit 1
fi

actual=$(sha256sum < "$archive")
if [[ "${actual%% *}" != "$checksum" ]]; then
  printf '%s\n' 'The latest backup checksum does not match.' >&2
  exit 1
fi

printf 'Latest PostgreSQL backup verified: %s, age %d seconds\n' "${archive##*/}" "$age"
