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
get / | grep 'id="root"' >/dev/null
# Do not follow a public redirect to the private route or disclose it to arbitrary hosts.
[[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$origin/admin") == 404 ]]
route=$(sed -n 's/^ADMIN_PATH=//p' /etc/asia-mai.env)
[[ $route =~ ^/[a-f0-9]{48}$ ]]
[[ $origin == http://127.0.0.1:3000 || $origin == "$(sed -n 's/^PUBLIC_ORIGIN=//p' /etc/asia-mai.env)" ]]
private_get() {
  printf 'url = "%s%s/%s"\n' "$origin" "$route" "$1" | curl -q --config - --fail --silent --max-time 10
}
private_get '' | grep 'data-dashboard="true"' >/dev/null
private_get app.webmanifest | grep '"display":"standalone"' >/dev/null
printf 'ASIA MAI OK | %s | database OK | orders LOCKED\n' "$origin"
