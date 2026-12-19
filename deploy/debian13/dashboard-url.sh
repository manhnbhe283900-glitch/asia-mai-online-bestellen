#!/bin/bash
# Show only on a trusted local terminal. Keep the path out of application logs.
set -euo pipefail
set +x
[[ $EUID -eq 0 && -t 1 ]] || { echo 'Open a private root terminal.' >&2; exit 1; }
route=$(sed -n 's/^ADMIN_PATH=//p' /etc/asia-mai.env)
origin=$(sed -n 's/^PUBLIC_ORIGIN=//p' /etc/asia-mai.env)
[[ $route =~ ^/[a-f0-9]{48}$ && $origin =~ ^https://[a-z0-9-]+\.de$ ]]
printf 'ASIA MAI - PRIVATE\n%s%s/\n' "$origin" "$route"
