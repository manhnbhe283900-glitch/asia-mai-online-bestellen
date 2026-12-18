#!/bin/bash
# Provision an existing Webhosting mailbox only after reading its outgoing server details.
set -euo pipefail
set +x
umask 077
[[ $EUID -eq 0 && -t 0 && -f /etc/asia-mai/smtp.env ]] || exit 1
cd /srv/asia-mai/current
read -rp 'Outgoing server from WCP (DNS name): ' host
read -rp 'TLS port from WCP (465 or 587): ' port
read -rp 'Sender and login (full mailbox): ' mailbox
domain=$(sed -n 's|^PUBLIC_ORIGIN=https://||p' /etc/asia-mai.env)
[[ $host =~ ^[a-zA-Z0-9.-]+\.(netcup\.net|webhosting\.systems)$ && $port =~ ^(465|587)$ ]] || {
  echo 'Check Netcup outgoing server and TLS port before entering a password.' >&2; exit 1; }
[[ $mailbox == *@"$domain" && $mailbox =~ ^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+$ ]] || exit 1
read -rsp 'Mailbox password (hidden): ' secret
printf '\n'
[[ -n $secret && $secret != *$'\r'* ]] || exit 1
# No credentials on argv. A failed TLS handshake/authentication leaves the existing file intact.
printf '%s' "$secret" | runuser -u asia-mai -- env -i PATH=/opt/asia-mai-node/bin:/usr/bin:/bin \
  node --input-type=module -e '
  import { readFileSync } from "node:fs"
  import { createTransport } from "nodemailer"
  const [host, value, user] = process.argv.slice(1)
  const port = Number(value)
  const transport = createTransport({
    host, port, secure: port === 465, requireTLS: true,
    connectionTimeout:15000, greetingTimeout:10000, socketTimeout:30000,
    tls: { minVersion:"TLSv1.2", rejectUnauthorized:true },
    auth: { user, pass:readFileSync(0,"utf8") }
  })
  try {
    await transport.verify()
  } catch {
    console.error("SMTP verification failed. Check WCP, firewall, TLS and credentials.")
    process.exitCode = 1
  } finally { transport.close() }
' -- "$host" "$port" "$mailbox"
tmp=$(mktemp /etc/asia-mai/smtp.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
# systemd EnvironmentFile double-quoted assignments
escaped=${secret//\\/\\\\}
escaped=${escaped//\"/\\\"}
unset secret
printf 'SMTP_HOST=%s\nSMTP_PORT=%s\nSMTP_USER=%s\nSMTP_FROM=%s\nSMTP_PASSWORD="%s"\n' \
  "$host" "$port" "$mailbox" "$mailbox" "$escaped" >"$tmp"
unset escaped
mv -T "$tmp" /etc/asia-mai/smtp.env
systemctl restart asia-mai.service
echo 'SMTP TLS and login verified. No test message sent.'
