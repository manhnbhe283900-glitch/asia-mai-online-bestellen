#!/bin/bash
# Live UI overlay for the pinned V4 installation. The app reads dist/index.html
# per request. Publish immutable assets first and replace only that entry point.
set -euo pipefail
set +x
umask 077
export PATH=/opt/asia-mai-node/bin:/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
fail(){ echo "STOP: $*" >&2; exit 1; }
[[ $EUID == 0 ]] || fail 'A root terminal is required.'
exec 9>/run/lock/asia-mai-dashboard.lock
flock -n 9 || fail 'Another maintenance operation is running.'
root=/srv/asia-mai
base=246c32436e4c1354caad0c8647dbe109a1da6103
source_rev=30d9d026f34bf553f8f604748250fd3d6a601d02
artifact_rev=ec78966076ae28185a6e152b3f749de2cdcc5f28
bundle_sha=f0299ca65f4defe8845c4c32bc638f05c635b103037a76f0aa0665ffe606c3b5
base_sha=f2328d2fd3b193ef7472e15f3121e7632e1d17f27d0a0d7cf77b17015ed72e4c
ui_sha=77ae368a2a465c58ccc132d739a5bb95ed61d8559239493f5d7a4738b5265b95
live="$root/$base"
dist="$live/dist"
store="$root/.dashboard-$source_rev"
cfg=/etc/asia-mai.env
smtp=/etc/asia-mai/smtp.env
public=https://asiamai-meckelfeld.de
local_origin=http://127.0.0.1:3000
case "${1:-}" in
  --update) target=$ui_sha; action=UPDATE ;;
  --rollback) target=$base_sha; action=ROLLBACK ;;
  *) fail 'Use --update or --rollback.' ;;
esac
hash(){ sha256sum "$1" | cut -d' ' -f1; }
[[ $(readlink -e "$root/current") == "$live" && -d $dist/assets && ! -L $dist && ! -L $dist/assets && ! -L $dist/index.html ]] || fail 'Expected the original V4 deployment.'
[[ $(cat "$live/.approved-source") == 132ef78f20d328b2d06c4155cfb38804702624a8ffc04226349db458ccc2b1fa ]] || fail 'Unexpected source checksum.'
[[ $(sed -n 's/^PRODUCTION_ORDERS=//p' "$cfg") == enabled ]] || fail 'Expected enabled. No setting changed.'
grep -Fxq "PUBLIC_ORIGIN=$public" "$cfg" && grep -Fxq 'NODE_ENV=production' "$cfg" || fail 'Unexpected production configuration.'
route=$(sed -n 's/^ADMIN_PATH=//p' "$cfg")
[[ $route =~ ^/[a-f0-9]{48}$ ]] || fail 'Unexpected private path.'
config_before=$(sha256sum "$cfg" "$smtp")
pid=$(systemctl show --property=MainPID --value asia-mai.service)
[[ $pid =~ ^[1-9][0-9]*$ ]] || fail 'Backend is not running.'
unchanged(){
  systemctl is-active --quiet asia-mai.service
  [[ $(readlink -e "$root/current") == "$live" && $(systemctl show --property=MainPID --value asia-mai.service) == "$pid" ]] || fail 'Backend changed during update.'
  [[ $(sha256sum "$cfg" "$smtp") == "$config_before" ]] || fail 'Environment changed during update.'
}
before=$(hash "$dist/index.html")
[[ $before == "$ui_sha" || $before == "$base_sha" ]] || fail 'Unrecognized UI. Refusing to overwrite it.'
work=$(mktemp -d "$root/.ui.XXXXXXXX")
swapping=no
cleanup(){
  local code=$?
  trap - EXIT INT TERM HUP
  if [[ $swapping == yes ]]; then
    # Leave all hashed files in place for pages which were opened during the switch.
    if [[ $(hash "$dist/index.html") == "$target" && $(hash "$work/previous") == "$before" ]]; then
      mv -Tf "$work/previous" "$dist/index.html"
      echo 'RESTORED PREVIOUS UI | CHECK HEALTH'
    fi
  fi
  if [[ $work == "$root"/.ui.???????? ]]; then rm -rf -- "$work"; fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
get(){ curl -q --max-time 12 --retry 1 -fsS -H 'Cache-Control: no-cache' "$1"; }
check_site(){
  local url=$1 index=$2 entry admin_js
  get "$url/api/health" | node -e 'if(JSON.parse(require("fs").readFileSync(0)).ok!==true)process.exit(1)'
  # A manual pause or missing heartbeat is the owner's operational state.
  # Verify the release flag separately and never override a gate.
  get "$url/api/availability" | node -e '
    const a=JSON.parse(require("fs").readFileSync(0))
    if(a.releaseLocked!==false || typeof a.accepting!=="boolean" || typeof a.preordering!=="boolean")process.exit(1)
    console.log("releaseLocked=false | accepting="+a.accepting+" | preordering="+a.preordering)'
  get "$url/" > "$work/served"
  [[ $(hash "$work/served") == "$index" ]] || fail 'Unexpected live index.'
  entry=$(grep -oE 'assets/index-[a-zA-Z0-9_-]+\.js' "$work/served")
  [[ $entry =~ ^assets/index-[a-zA-Z0-9_-]+\.js$ ]] || fail 'Missing entry script.'
  get "$url/$entry" | cmp - "$dist/$entry"
  admin_js=$(grep -oE 'assets/Admin-[a-zA-Z0-9_-]+\.js' "$dist/$entry" | sort -u)
  [[ $admin_js =~ ^assets/Admin-[a-zA-Z0-9_-]+\.js$ ]] || fail 'Missing Dashboard script.'
  get "$url/$admin_js" | cmp - "$dist/$admin_js"
  printf 'url = "%s%s/"\n' "$url" "$route" | curl -q --config - -fsS --max-time 12 > "$work/private"
  grep -Fq 'data-dashboard="true"' "$work/private"
  grep -Fq "$entry" "$work/private"
  [[ $(curl -q -sS --max-time 10 -o /dev/null -w '%{http_code}' "$url/admin") == 404 ]] || fail 'Unexpected public admin route.'
  echo "HEALTH OK | $url"
}
unchanged
check_site "$local_origin" "$before"
check_site "$public" "$before"
if [[ $before == "$target" ]]; then echo "ALREADY AT TARGET | $action | ORDERS ENABLED"; exit 0; fi
if [[ -d $store && ! -L $store ]]; then
  cp "$store/ui.tar.gz" "$work/ui.tar.gz"
elif [[ $action == UPDATE && ! -e $store && ! -L $store ]]; then
  curl -q -fsS --proto '=https' --max-time 90 --retry 2 \
    "https://raw.githubusercontent.com/manhnbhe283900-glitch/asia-mai-online-bestellen/$artifact_rev/deploy/debian13/dashboard-30d9d02.tar.gz" -o "$work/ui.tar.gz"
else
  fail 'Rollback archive unavailable.'
fi
[[ $(hash "$work/ui.tar.gz") == "$bundle_sha" ]] || fail 'UI archive checksum mismatch.'
tar -xzf "$work/ui.tar.gz" --no-same-owner -C "$work"
[[ $(cat "$work/REVISION") == "$source_rev" && $(hash "$work/index.html") == "$ui_sha" ]] || fail 'UI revision mismatch.'
echo "VERIFIED UI COMMIT $source_rev"
if [[ $action == UPDATE ]]; then
  (cd "$dist"; sha256sum --quiet --strict -c "$work/$base.sha256")
fi
# The normal online SQLite backup runs while sales, mail and print continue.
systemctl is-active --quiet asia-mai-backup.timer
touch "$work/start"
systemctl start asia-mai-backup.service
backup=$(find /var/lib/asia-mai-backups -maxdepth 1 -type f -name 'asia-mai-*.tar.age' -newer "$work/start" -print -quit)
[[ -n $backup && -s $backup ]] || fail 'Missing fresh backup.'
age -d -i /etc/asia-mai/backup.key "$backup" | tar -tf - | grep -Fx data/manifest.json >/dev/null
echo "BACKUP OK | ${backup##*/}"
unchanged
if [[ $action == UPDATE ]]; then
  if [[ ! -e $store ]]; then
    mkdir "$work/recovery"
    cp "$dist/index.html" "$work/recovery/previous.html"
    cp "$work/ui.tar.gz" "$work/recovery/"
    mv -T "$work/recovery" "$store"
  fi
  [[ $(hash "$store/previous.html") == "$base_sha" ]] || fail 'Rollback index checksum mismatch.'
  for file in "$work"/assets/*; do
    dest="$dist/assets/${file##*/}"
    [[ -f $file && ! -L $file && ! -L $dest ]] || fail 'Unexpected asset.'
    if [[ -e $dest ]]; then cmp "$file" "$dest"; continue; fi
    install -o root -g asia-mai -m 0640 "$file" "$work/asset"
    ln "$work/asset" "$dest"
    unlink "$work/asset"
  done
  next="$work/index.html"
  manifest="$work/$source_rev.sha256"
else
  next="$store/previous.html"
  manifest="$work/$base.sha256"
fi
# Check every target asset and the HTML before the atomic rename.
grep '  assets/' "$manifest" > "$work/files"
(cd "$dist"; sha256sum --quiet --strict -c "$work/files")
install -o root -g asia-mai -m 0640 "$next" "$work/next"
cp -p "$dist/index.html" "$work/previous"
[[ $(hash "$work/previous") == "$before" && $(hash "$work/next") == "$target" ]] || fail 'Entry point changed.'
unchanged
swapping=yes
mv -Tf "$work/next" "$dist/index.html"
(cd "$dist"; sha256sum --quiet --strict -c "$manifest")
check_site "$local_origin" "$target"
check_site "$public" "$target"
unchanged
swapping=no
echo "ASIA MAI UI $action OK | BACKUP OK | SAME BACKEND PID | SMTP UNCHANGED | ORDERS ENABLED"
