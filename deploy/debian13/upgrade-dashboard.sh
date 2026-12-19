#!/bin/bash
# Single-purpose upgrade for the existing locked Debian 13 Netcup deployment.
set -euo pipefail
set +x
umask 077
export PATH=/opt/asia-mai-node/bin:/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
fail() { echo "STOP: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || fail 'Use root in a trusted terminal.'
exec 9>/run/lock/asia-mai-dashboard.lock
flock -n 9 || fail 'Another upgrade is running.'
root=/srv/asia-mai
previous=26e31f54ec6a9c7868ab1e81c788402a13f45b20
release=0698c38cbc7d11a4b15b200a0263899f170fea64
tarhash=1a4e3686c66a042331e9ad05b019ab21c5a8fb3ef7c9f1fb0c6ce02d05e7c1e9
cfg=/etc/asia-mai.env
smtp=/etc/asia-mai/smtp.env
old=$(readlink -e "$root/current")
origin=$(sed -n 's/^PUBLIC_ORIGIN=//p' "$cfg")
[[ $origin == https://asiamai-meckelfeld.de ]] || fail 'Unexpected origin.'
[[ -L $root/current && -s /var/lib/asia-mai/orders.sqlite && -s $smtp ]] || fail 'Incomplete installation.'
[[ $(sed -n 's/^PRODUCTION_ORDERS=//p' "$cfg") == locked ]] || fail 'Orders must already be locked.'
[[ $(sed -n 's/^NODE_ENV=//p' "$cfg") == production ]] || fail 'Expected production settings.'
systemctl is-active --quiet asia-mai.service
systemctl is-active --quiet asia-mai-backup.timer
if [[ $old == "$root/$release" ]]; then
  bash "$old/deploy/debian13/verify.sh" "$origin"
  echo 'ALREADY UPDATED'
  exit 0
fi
[[ $old == "$root/$previous" && ! -e $root/$release && ! -L $root/$release ]] || fail 'Unexpected release. Nothing overwritten.'
! grep -q '^ADMIN_PATH=' "$cfg" || fail 'Private path already configured.'
bash "$old/deploy/debian13/verify.sh"
smtp_before=$(sha256sum "$smtp")
work=$(mktemp -d "$root/.check.XXXXXXXX")
stage=$(mktemp -d "$root/.build.XXXXXXXX")
switching=no
cleanup() {
  local code=$?
  trap - EXIT
  if [[ $switching == yes ]]; then
    echo 'Verification failed. Restoring previous application and configuration.' >&2
    ln -s "$old" "$work/rollback" && mv -Tf "$work/rollback" "$root/current" || exit 1
    install -m 0600 "$work/original.env" "$cfg"
    systemctl restart asia-mai.service
    mv -T "$root/$release" "$stage"
    echo 'ROLLBACK: check the service. No database or SMTP restore was run.' >&2
  fi
  # Only private temporary directories created above. Never the live release, DB or backups.
  if [[ $stage == "$root"/.build.???????? && $work == "$root"/.check.???????? ]]; then
    rm -rf -- "$stage" "$work"
  fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 1' HUP TERM INT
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
diff -qr "$old/migrations" "$stage/migrations"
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
echo 'Creating and verifying the encrypted pre-deployment backup...'
cp -p "$cfg" "$work/original.env"
touch "$work/backup-start"
systemctl start asia-mai-backup.service
backup=$(find /var/lib/asia-mai-backups -maxdepth 1 -type f -name 'asia-mai-*.tar.age' -newer "$work/backup-start" -print -quit)
[[ -n $backup && -s $backup ]] || fail 'No new backup.'
age -d -i /etc/asia-mai/backup.key "$backup" | tar -tf - | grep -Fx data/manifest.json >/dev/null
echo "BACKUP OK: ${backup##*/}"
cmp "$cfg" "$work/original.env"
[[ $(sha256sum "$smtp") == "$smtp_before" && $(readlink -e "$root/current") == "$old" ]] || fail 'Configuration changed.'
bash "$old/deploy/debian13/verify.sh"
cp -p "$cfg" "$work/next.env"
printf '\nADMIN_PATH=/%s\n' "$(openssl rand -hex 24)" >> "$work/next.env"
grep -Eq '^ADMIN_PATH=/[a-f0-9]{48}$' "$work/next.env" || fail 'Private path generation failed.'
ln -s "$root/$release" "$work/active"
mv -T "$stage" "$root/$release"
switching=yes
install -m 0600 "$work/next.env" "$cfg"
mv -Tf "$work/active" "$root/current"
systemctl restart asia-mai.service
for ((i=0;i<35;i++)); do
  if curl -q --max-time 2 -sf http://127.0.0.1:3000/api/health >/dev/null; then break; fi
  sleep 1
done
bash "$root/current/deploy/debian13/verify.sh"
bash "$root/current/deploy/debian13/verify.sh" "$origin"
systemctl is-active --quiet asia-mai.service
[[ $(sha256sum "$smtp") == "$smtp_before" ]] || fail 'SMTP settings changed.'
switching=no
echo 'DASHBOARD OK | OLD /admin 404 | BACKUP OK | SMTP UNCHANGED | ORDERS LOCKED'
