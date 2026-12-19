#!/bin/bash
# One internal probe using the production SMTP settings. Never starts the order worker.
set -euo pipefail
set +x
cd /srv/asia-mai/current
[[ $EUID -eq 0 && -s /etc/asia-mai/smtp.env ]] || { echo 'STOP: root and SMTP setup required.'; exit 1; }
[[ ${1:-} == --send-once && $# == 1 ]] || { echo 'No mail sent. Use --send-once for a single self-test.'; exit 1; }
systemctl is-active --quiet asia-mai.service
bash deploy/debian13/verify.sh
domain=$(sed -n 's|^PUBLIC_ORIGIN=https://||p' /etc/asia-mai.env)
[[ $domain =~ ^[a-z0-9-]+\.de$ ]] || { echo 'STOP: missing restaurant domain.'; exit 1; }
# PID 1 reads the protected EnvironmentFile using the same quoting rules as the backend.
# No password on argv and no permission to read the order database.
rc=0
systemd-run --quiet --collect --wait --pipe --unit=asia-mai-mail-check \
  -p User=asia-mai -p WorkingDirectory=/srv/asia-mai/current \
  -p EnvironmentFile=/etc/asia-mai/smtp.env -p NoNewPrivileges=yes \
  -p ProtectSystem=strict -p InaccessiblePaths=/var/lib/asia-mai -p RuntimeMaxSec=120 \
  /opt/asia-mai-node/bin/node --input-type=module - "$domain" <<'NODE' || rc=$?
import { createTransport } from 'nodemailer'
import { smtpConfigured } from './backend/email.js'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

const { SMTP_HOST:host, SMTP_USER:user, SMTP_PASSWORD:pass, SMTP_PORT, SMTP_FROM } = process.env
if (!smtpConfigured || !/^mx[0-9]+\.netcup\.net$/.test(host) || SMTP_PORT !== '465'
    || user !== SMTP_FROM || user !== 'info@' + process.argv[2] || /[\r\n\0]/.test(pass)) {
  console.error('STOP: expected Netcup SMTPS and the restaurant info mailbox.')
  process.exit(1)
}
const id = randomUUID()
const subject = 'ASIA MAI - SMTP-Test ' + id
const messageId = '<' + id + '@' + user.split('@')[1] + '>'
const mail = createTransport({
  host, port:465, secure:true, requireTLS:true, auth:{user,pass},
  tls:{minVersion:'TLSv1.2',rejectUnauthorized:true},
  connectionTimeout:15000, greetingTimeout:10000, socketTimeout:20000,
  disableFileAccess:true, disableUrlAccess:true
})
console.log(subject)
try {
  const result = await mail.sendMail({
    from:{name:'ASIA MAI',address:user}, to:{address:user}, subject, messageId,
    text:'Interner Versandtest von ASIA MAI. Es wurde keine Bestellung aufgegeben. Bitte nichts zubereiten oder ausdrucken.',
    headers:{'Auto-Submitted':'auto-generated'}
  })
  if (result.accepted?.length !== 1 || result.accepted[0] !== user || result.rejected?.length) throw Error()
  console.log('SMTP ACCEPTED')
} catch {
  console.error('SMTP NOT CONFIRMED. Check the mailbox before retrying.')
  process.exitCode = 2
} finally {
  mail.close()
}
// Search only this Message-ID. No FETCH, no message bodies, no mailbox flag changes.
const config = 'user = "' + user + ':' + pass.replaceAll('\\','\\\\').replaceAll('"','\\"') + '"\n'
const query = encodeURIComponent('HEADER Message-ID "' + messageId + '"')
let found = false
for (const delay of [1000,3000,6000,10000]) {
  await sleep(delay)
  const check = spawnSync('/usr/bin/curl', [
    '-q','--silent','--fail','--noproxy','*','--max-time','8','--tlsv1.2','--config','-',
    'imaps://' + host + ':993/INBOX?' + query
  ], { input:config, env:{LANG:'C'}, encoding:'utf8', timeout:10000 })
  if (check.status !== 0) { console.log('IMAP CHECK UNAVAILABLE'); break }
  if (/^\* SEARCH [1-9]\d*(?:\s|$)/m.test(check.stdout)) { found = true; break }
}
if (found) {
  console.log('IMAP INBOX VERIFIED')
} else {
  console.log('INBOX NOT CONFIRMED. Check Inbox and Spam using the subject above. Do not resend.')
  process.exitCode ||= 3
}
NODE
bash deploy/debian13/verify.sh
exit "$rc"
