#!/bin/bash
# Called by a dedicated systemd oneshot. Its private /run directory is removed on exit.
set -euo pipefail
umask 077
: "${STATE_DIRECTORY:?}" "${RUNTIME_DIRECTORY:?}" "${CREDENTIALS_DIRECTORY:?}"
stage=$(mktemp -d "$RUNTIME_DIRECTORY/snapshot.XXXXXX")
name="asia-mai-$(date -u +%Y%m%dT%H%M%SZ)-${stage##*.}.tar.age"
out="$STATE_DIRECTORY/$name"
/opt/asia-mai-node/bin/node scripts/backup.js "$stage/data"
# Write the ciphertext first, then atomically publish it. No identity in this unit.
tar -C "$stage" -cf - data | age -R "$CREDENTIALS_DIRECTORY/recipient" -o "$out.partial"
test -s "$out.partial"
mv -T "$out.partial" "$out"
printf 'Backup OK: %s\n' "$name"
# Rotate only files created by this timer after a successful replacement.
find "$STATE_DIRECTORY" -maxdepth 1 -type f -name 'asia-mai-????????T??????Z-??????.tar.age' -mtime +13 -delete
