#!/bin/bash
# Netcup, existing locked v3 deployment only. No secrets accepted on the command line.
set -euo pipefail
set +x
umask 077
export PATH=/opt/asia-mai-node/bin:/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
fail(){ echo "STOP: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || fail 'Use a root terminal.'
exec 9>/run/lock/asia-mai-dashboard.lock
flock -n 9 || fail 'Another update is running.'
root=/srv/asia-mai
previous=45d569d42ea91a3452ccc165dbc0689add8990e7
release=246c32436e4c1354caad0c8647dbe109a1da6103
tarhash=132ef78f20d328b2d06c4155cfb38804702624a8ffc04226349db458ccc2b1fa
cfg=/etc/asia-mai.env
smtp=/etc/asia-mai/smtp.env
db=/var/lib/asia-mai/orders.sqlite
origin=https://asiamai-meckelfeld.de
old=$(readlink -e "$root/current")
target="$root/$release"
direction=up
inverse=down
[[ -L $root/current && -s $db && -s $smtp && -d $root/$previous ]] || fail 'Unexpected installation.'
grep -qx 'PRODUCTION_ORDERS=locked' "$cfg" && grep -qx 'NODE_ENV=production' "$cfg" || fail 'Production lock required.'
grep -Fxq "PUBLIC_ORIGIN=$origin" "$cfg" && grep -Fxq "DB_PATH=$db" "$cfg" || fail 'Unexpected production configuration.'
grep -Eq '^ADMIN_PATH=/[a-f0-9]{48}$' "$cfg" || fail 'Expected private Dashboard.'
systemctl is-active --quiet asia-mai.service
systemctl is-active --quiet asia-mai-backup.timer
case "${1:-}" in
  --rollback)
    direction=down; inverse=up; target="$root/$previous"
    [[ $old == "$root/$release" ]] || fail 'Not on the expected release.' ;;
  --update)
    if [[ $old == "$target" ]]; then
      bash "$old/deploy/debian13/verify.sh" "$origin"
      echo 'ALREADY UPDATED | ORDERS LOCKED'
      exit 0
    fi
    [[ $old == "$root/$previous" ]] || fail 'Unexpected source revision.' ;;
  *) fail 'Specify --update or --rollback.' ;;
esac
bash "$old/deploy/debian13/verify.sh"
before=$(sha256sum "$cfg" "$smtp")
work=$(mktemp -d "$root/.check.XXXXXXXX")
stage=$(mktemp -d "$root/.build.XXXXXXXX")
switching=no
migrated=no
schema(){
  (cd "$root/$release"; runuser -u asia-mai -- env -i PATH="$PATH" PRODUCTION_ORDERS=locked DB_PATH="$db" \
    SMTP_FROM="$(sed -n 's/^SMTP_FROM=//p' "$smtp")" /opt/asia-mai-node/bin/node deploy/debian13/station-schema.js "$1")
}
ready(){
  local i
  for ((i=0;i<35;i++)); do
    if curl -q --max-time 2 -sf http://127.0.0.1:3000/api/health >/dev/null; then
      bash "$root/current/deploy/debian13/verify.sh"
      return 0
    fi
    sleep 1
  done
  return 1
}
cleanup(){
  local code=$?
  trap - EXIT
  if [[ $switching == yes ]]; then
    echo 'Verification failed. Reverting the release without restoring any order or queue.'
    systemctl stop asia-mai.service
    if [[ $migrated == yes ]]; then schema "$inverse"; fi
    ln -s "$old" "$work/revert"
    mv -Tf "$work/revert" "$root/current"
    systemctl start asia-mai.service
    ready
    echo 'REVERTED | ORDERS LOCKED'
  fi
  if [[ $stage == "$root"/.build.???????? && $work == "$root"/.check.???????? ]]; then
    rm -rf -- "$stage" "$work"
  fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 1' HUP TERM INT
if [[ $direction == up && ! -e $target && ! -L $target ]]; then
echo 'Checking pinned source...'
curl -q -fsSL --proto '=https' --proto-redir '=https' --max-time 240 --retry 2 \
  "https://codeload.github.com/manhnbhe283900-glitch/asia-mai-online-bestellen/tar.gz/$release" -o "$work/code.tgz"
[[ $(gzip -dc "$work/code.tgz" | sha256sum) == "$tarhash  -" ]] || fail 'Release checksum mismatch.'
files=()
for f in backend migrations seed src public scripts deploy package.json package-lock.json server.js index.html; do
  files+=("asia-mai-online-bestellen-$release/$f")
done
tar -xzf "$work/code.tgz" --strip-components=1 --no-same-owner -C "$stage" "${files[@]}"
cmp "$old/package-lock.json" "$stage/package-lock.json"
for f in 001.sql 002.sql 003.sql; do cmp "$old/migrations/$f" "$stage/migrations/$f"; done
echo 'Building separately. Existing service remains online.'
(
  cd "$stage"
  chown -Rh nobody:nogroup "$stage"
  builder() { runuser -u nobody -- env -i HOME="$stage" PATH="$PATH" LANG=C.UTF-8 "$@"; }
  builder npm ci --include=dev --ignore-scripts --no-audit --no-fund --loglevel=error
  builder npm run build >"$work/build.log" 2>&1 || fail 'Build failed.'
  builder npm prune --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error
  builder node --input-type=module -e "import './backend/app.js'; import 'sharp'"
  [[ -f dist/index.html && ! -e dist/admin.webmanifest && -f dist/dashboard-512.png ]]
  mv -T .npm "$work/npm-cache" 2>/dev/null || true
  chown -Rh root:asia-mai "$stage"
  chmod -R u=rwX,g=rX,o= "$stage"
)
  printf '%s\n' "$tarhash" >"$stage/.approved-source"
  mv -T "$stage" "$target"
fi
[[ ! -L $root/$release && -d $root/$release && $(cat "$root/$release/.approved-source") == "$tarhash" ]] || fail 'Unexpected or unverified release.'
schema check
echo 'Verifying a fresh encrypted backup...'
touch "$work/start"
systemctl start asia-mai-backup.service
backup=$(find /var/lib/asia-mai-backups -maxdepth 1 -type f -name 'asia-mai-*.tar.age' -newer "$work/start" -print -quit)
[[ -n $backup && -s $backup ]] || fail 'No new backup.'
age -d -i /etc/asia-mai/backup.key "$backup" | tar -tf - | grep -Fx data/manifest.json >/dev/null
echo "BACKUP OK: ${backup##*/}"
[[ $(sha256sum "$cfg" "$smtp") == "$before" && $(readlink -e "$root/current") == "$old" ]] || fail 'Configuration changed.'
bash "$old/deploy/debian13/verify.sh"
ln -s "$target" "$work/active"
switching=yes
systemctl stop asia-mai.service
schema check
schema "$direction"
migrated=yes
mv -Tf "$work/active" "$root/current"
systemctl start asia-mai.service
ready
bash "$root/current/deploy/debian13/verify.sh" "$origin"
if [[ $direction == up ]]; then
  curl -q -fsS --max-time 15 "$origin/api/shop" | node -e '
  const s=JSON.parse(require("node:fs").readFileSync(0))
  if (s.availability.preordering !== false || !s.site.imprint || !Array.isArray(s.site.substances) || !s.availability.releaseLocked || s.availability.accepting) process.exit(1)'
fi
systemctl is-active --quiet asia-mai.service
[[ $(sha256sum "$cfg" "$smtp") == "$before" ]] || fail 'Unexpected configuration change.'
switching=no
echo "ASIA MAI PREORDER $direction OK | BACKUP OK | SMTP UNCHANGED | ORDERS LOCKED"
