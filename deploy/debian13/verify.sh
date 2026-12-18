#!/bin/bash
# Does not submit an order or send a notification.
set -euo pipefail
origin=${1:-http://127.0.0.1:3000}
get() { curl --fail --silent --show-error --max-time 10 "$origin$1"; }
get /api/health | /opt/asia-mai-node/bin/node -e '
  const data = JSON.parse(require("node:fs").readFileSync(0))
  if (data.ok !== true) process.exit(1)'
get /api/availability | /opt/asia-mai-node/bin/node -e '
  const data = JSON.parse(require("node:fs").readFileSync(0))
  if (data.accepting !== false || data.releaseLocked !== true || !data.phone) process.exit(1)'
for page in / /admin; do get "$page" | grep 'id="root"' >/dev/null; done
printf 'ASIA MAI OK | %s | database OK | orders LOCKED\n' "$origin"
