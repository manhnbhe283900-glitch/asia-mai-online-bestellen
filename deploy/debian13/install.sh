#!/bin/bash
# First installation on a dedicated, empty Debian 13 VM. Run from a verified archive.
set -Eeuo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
fail() { echo "STOP: $*" >&2; exit 1; }
trap 'echo "STOP at line $LINENO. Inspect locally. Do not send passwords, keys or environment files." >&2' ERR
[[ $EUID -eq 0 ]] || fail 'Root required on this VM.'
[[ -d /run/systemd/system ]] || fail 'systemd is required.'
[[ $(cut -d. -f1 /etc/debian_version) == 13 ]] || fail 'Expected Debian 13.'
domain=${1:-}
revision=${2:-}
[[ $domain =~ ^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.de$ ]] || fail 'Expected apex .de hostname.'
[[ $revision =~ ^[a-f0-9]{40}$ ]] || fail 'Expected exact Git revision.'
cd "$(dirname "$0")/../.."
[[ -f package-lock.json && -f deploy/debian13/Caddyfile && ! -e .env ]] || fail 'Use a fresh release archive.'
for p in /etc/asia-mai{,.env} /var/lib/asia-mai{,-backups} /opt/asia-mai-node /srv/asia-mai \
         /etc/caddy/Caddyfile /etc/systemd/system/asia-mai*; do
  [[ ! -e "$p" && ! -L "$p" ]] || fail "Already configured: $p. Refusing to overwrite."
done
if id asia-mai >/dev/null 2>&1 || getent group asia-mai >/dev/null; then fail 'Account already exists.'; fi
case "$(dpkg --print-architecture)" in
  amd64) arch=x64; sha=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 ;;
  arm64) arch=arm64; sha=1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31 ;;
  *) fail 'Unsupported CPU.' ;;
esac
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends --no-remove ca-certificates curl xz-utils openssl tar iproute2 age util-linux tzdata
busy=$(ss -Hlnt '( sport = :80 or sport = :443 or sport = :3000 or sport = :2019 )')
[[ -z $busy ]] || fail 'Port 80, 443, 3000 or 2019 is occupied.'
work=$(mktemp -d /var/tmp/asia-mai.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
nodepack=node-v24.24.0-linux-$arch.tar.xz
curl --proto '=https' --proto-redir '=https' --retry 3 -fsSL "https://nodejs.org/dist/v24.24.0/$nodepack" -o "$work/node.tar.xz"
printf '%s  %s\n' "$sha" "$work/node.tar.xz" | sha256sum --check
apt-get install -y --no-install-recommends --no-remove caddy
install -d -m 755 /opt/asia-mai-node /srv/asia-mai
tar -xJf "$work/node.tar.xz" -C /opt/asia-mai-node --strip-components=1 --no-same-owner --same-permissions
export PATH=/opt/asia-mai-node/bin:$PATH
[[ $(node --version) == v24.24.0 ]] || fail 'Unexpected Node version.'
useradd --system --user-group --home-dir /var/lib/asia-mai --no-create-home --shell /usr/sbin/nologin asia-mai
release=/srv/asia-mai/$revision
install -d -m 750 -o asia-mai -g asia-mai "$release"
# Explicit allowlist. No local configs, data, Windows binary, git files or credentials.
cp -R backend migrations seed src public scripts deploy package.json package-lock.json server.js index.html "$release/"
chown -R asia-mai:asia-mai "$release"
chmod -R u+rwX,go-rwx "$release"
cd "$release"
as_app() {
  runuser -u asia-mai -- env -i HOME="$release" PATH="$PATH" LANG=C.UTF-8 "$@"
}
as_app npm ci --include=dev --ignore-scripts --no-audit --no-fund
as_app npm run build
as_app npm prune --omit=dev --ignore-scripts --no-audit --no-fund
as_app node --input-type=module -e "import 'sharp'; import './backend/app.js'"
chown -Rh root:asia-mai "$release"
chmod -R u=rwX,g=rX,o= "$release"
ln -s "$release" /srv/asia-mai/current
install -d -m 0700 /etc/asia-mai
install -d -o asia-mai -g asia-mai -m 0700 /var/lib/asia-mai /var/lib/asia-mai/media
# Password and print credential are generated only on the destination. Never in logs.
(
  cd /var/lib/asia-mai
  as_app node "$release/scripts/password.js" --init
) > /etc/asia-mai/initial-login
install -m 0600 /var/lib/asia-mai/.env /etc/asia-mai.env
unlink /var/lib/asia-mai/.env
cat >>/etc/asia-mai.env <<EOF
NODE_ENV=production
PRODUCTION_ORDERS=locked
HOST=127.0.0.1
PORT=3000
TRUST_PROXY=1
PUBLIC_ORIGIN=https://$domain
DB_PATH=/var/lib/asia-mai/orders.sqlite
MEDIA_DIR=/var/lib/asia-mai/media
RETENTION_DAYS=30
EOF
install -m 0600 /dev/null /etc/asia-mai/smtp.env
age-keygen -o /etc/asia-mai/backup.key 2>"$work/age.log"
age-keygen -y /etc/asia-mai/backup.key >/etc/asia-mai/backup.pub
install -m 0644 deploy/asia-mai.service deploy/debian13/asia-mai-backup.{service,timer} /etc/systemd/system/
install -D -m 0644 deploy/debian13/production.conf /etc/systemd/system/asia-mai.service.d/production.conf
# load the service only on loopback, before public TLS routing
systemctl daemon-reload
systemctl enable --now asia-mai.service
for ((i=0;i<30;i++)); do
  if curl -sf --max-time 2 http://127.0.0.1:3000/api/health >/dev/null; then break; fi
  sleep 1
done
bash deploy/debian13/verify.sh || { systemctl stop asia-mai.service; fail 'Backend check failed.'; }
systemctl start asia-mai-backup.service
shopt -s nullglob
copies=(/var/lib/asia-mai-backups/asia-mai-*.tar.age)
(( ${#copies[@]} > 0 )) || fail 'First backup unavailable.'
age -d -i /etc/asia-mai/backup.key "${copies[0]}" | tar -tf - | grep -Fx data/manifest.json >/dev/null
systemctl enable --now asia-mai-backup.timer
sed "s/DOMAIN/$domain/g" deploy/debian13/Caddyfile >"$work/Caddyfile"
caddy validate --config "$work/Caddyfile" --adapter caddyfile
cp /etc/caddy/Caddyfile /etc/asia-mai/Caddyfile.original
install -m 0644 "$work/Caddyfile" /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy
for service in asia-mai.service asia-mai-backup.timer caddy.service; do
  systemctl is-enabled --quiet "$service"
  systemctl is-active --quiet "$service"
done
printf 'READY %s | LOCAL OK | ORDERS LOCKED | BACKUP OK | public DNS and HTTPS still need verification\n' "$revision"
