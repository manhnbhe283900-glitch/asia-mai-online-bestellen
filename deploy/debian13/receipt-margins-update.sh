#!/bin/bash
# Receipt margins only. No schema migration or settings writes by this updater.
set -euo pipefail
set +x
umask 077
export PATH=/opt/asia-mai-node/bin:/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
fail(){ echo "STOP: $*" >&2; exit 1; }
[[ $EUID == 0 ]] || fail 'Use a root terminal.'
exec 9>/run/lock/asia-mai-dashboard.lock
flock -n 9 || fail 'Another maintenance operation is running.'
root=/srv/asia-mai
base=b8fa644d00241de7d7c115bb421b25d69a683c36
source_rev=923fd16b545188f7df37c616a0fd43f80005fe7d
artifact_rev=e5b9ff1416d4c8600160cd14a3558426b2713c0c
bundle_sha=52b4859a1940120392fb70fb9dd9ac65205a6f694440797779cd7c5f4f3269a7
previous="$root/$base"
release="$root/$source_rev"
cfg=/etc/asia-mai.env
smtp=/etc/asia-mai/smtp.env
db=/var/lib/asia-mai/orders.sqlite
public=https://asiamai-meckelfeld.de
local_origin=http://127.0.0.1:3000
case "${1:-}" in
  --update) target=$release; action=UPDATE ;;
  --rollback) target=$previous; action=ROLLBACK ;;
  *) fail 'Specify --update or --rollback.' ;;
esac
cd /
old=$(readlink -e "$root/current")
[[ -L $root/current && ( $old == "$previous" || $old == "$release" ) && -s $db && -s $smtp ]] || fail 'Unexpected installation.'
[[ ! -L $previous && ! -L $release && $(cat "$previous/.approved-source") == 638fe69145f8c05a4f956f80b31d3b90dbbed1f136ef0600c4ed01ed6aaa17ad ]] || fail 'Expected handover release b8fa644.'
[[ $(sed -n 's/^PRODUCTION_ORDERS=//p' "$cfg") == enabled ]] || fail 'Expected enabled. Nothing changed.'
grep -Fxq "PUBLIC_ORIGIN=$public" "$cfg" && grep -Fxq 'NODE_ENV=production' "$cfg" && grep -Fxq "DB_PATH=$db" "$cfg" || fail 'Unexpected production configuration.'
route=$(sed -n 's/^ADMIN_PATH=//p' "$cfg")
[[ $route =~ ^/[a-f0-9]{48}$ ]] || fail 'Unexpected private path.'
config_before=$(sha256sum "$cfg" "$smtp")
hash(){ sha256sum "$1" | cut -d' ' -f1; }
get(){ curl -q --max-time 12 --retry 1 -fsS -H 'Cache-Control: no-cache' "$1"; }
work=$(mktemp -d "$root/.bon-margins.XXXXXXXX")
switching=no
# Read the live printer profile through the verified target code. Never force
# margins from a screenshot or print credentials into the deployment journal.
profile(){
  (cd "$release" && runuser -u asia-mai -- env -i PATH="$PATH" node --input-type=module - "$db" <<'NODE'
import {DatabaseSync} from 'node:sqlite'
import {config} from './backend/db.js'
import {receiptHTML, sample, maxReceiptMargin} from './src/receipt.js'
const db = new DatabaseSync(process.argv[2],{readOnly:true})
const {printer:p} = config(db)
db.close()
const mm=[p.left,p.right,p.top,p.bottom]
if (!mm.every(v=>Number.isFinite(v) && v>=0 && v<=maxReceiptMargin) || p.width-p.left-p.right<32)
  throw Error('Review the current printer margins before updating.')
const now = new Date()
const html = receiptHTML(sample(now),p,now)
if (!html.includes('padding:'+p.top+'mm .25mm '+p.bottom+'mm}')) throw Error('Receipt settings mismatch')
console.log('PAPER '+p.width+' mm | LEFT / RIGHT / TOP / BOTTOM = '+mm.join(' / ')+' mm')
NODE
  )
}
ready(){
  local i
  for ((i=0;i<40;i++)); do
    if curl -q --max-time 2 -fs "$local_origin/api/health" 2>/dev/null | node -e 'if(JSON.parse(require("fs").readFileSync(0)).ok!==true)process.exit(1)' 2>/dev/null; then
      systemctl is-active --quiet asia-mai.service
      return $?
    fi
    sleep .5
  done
  return 1
}
cleanup(){
  local code=$?
  trap - EXIT INT TERM HUP
  if [[ $switching == yes ]]; then
    echo 'Verification failed. Restoring previous code without reverting any sales.'
    if [[ $(readlink -e "$root/current") == "$target" ]] &&
       mv -Tf "$work/revert" "$root/current" && systemctl restart asia-mai.service && ready; then
      echo 'RESTORED PREVIOUS RELEASE | LOCAL HEALTH OK'
    else
      echo 'URGENT: check asia-mai.service and /srv/asia-mai/current immediately.' >&2
    fi
  fi
  if [[ $work == "$root"/.bon-margins.???????? ]]; then rm -rf -- "$work"; fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
unchanged(){
  systemctl is-active --quiet asia-mai.service
  [[ $(readlink -e "$root/current") == "$1" && $(sha256sum "$cfg" "$smtp") == "$config_before" ]] || fail 'Release or environment changed.'
}
check_site(){
  local url=$1 dist=$2/dist entry admin_js
  get "$url/api/health" | node -e 'if(JSON.parse(require("fs").readFileSync(0)).ok!==true)process.exit(1)'
  get "$url/api/availability" | node -e '
    const a=JSON.parse(require("fs").readFileSync(0))
    if(a.releaseLocked!==false || typeof a.accepting!=="boolean" || typeof a.preordering!=="boolean")process.exit(1)
    console.log("releaseLocked=false | accepting="+a.accepting+" | preordering="+a.preordering)'
  if [[ $2 == "$release" ]]; then
    get "$url/api/shop" | node -e '
      const d=JSON.parse(require("fs").readFileSync(0)).schedule.deliveryCutoffs
      if(!Array.isArray(d)||d.length!==7)process.exit(1)'
  fi
  get "$url/" > "$work/served"
  cmp -s "$work/served" "$dist/index.html" || fail 'Unexpected live index.'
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
  [[ $(curl -q -sS --max-time 10 -o /dev/null -w '%{http_code}' "$url/api/admin/history/days") == 401 ]] || fail 'Expected staff authentication.'
  echo "HEALTH OK | $url"
}
idle(){
  # Do not stop a worker after it has started transmitting a message or receipt.
  runuser -u asia-mai -- env -i PATH="$PATH" node --input-type=module - "$db" <<'NODE'
import {DatabaseSync} from 'node:sqlite'
const db = new DatabaseSync(process.argv[2],{readOnly:true})
if (db.prepare('PRAGMA user_version').get().user_version !== 4) throw Error('Expected V4 schema')
for (const q of ["print_jobs WHERE status='claimed'", "mail_jobs WHERE state='sending'",
  "sales WHERE mail='sending'", "owner_mail WHERE state='sending'", "pickup_offers WHERE state='sending'"]) {
  if(db.prepare('SELECT 1 FROM '+q+' LIMIT 1').get()){
    console.error('STOP: printing or mail in progress. Retry after it finishes.')
    process.exit(1)
  }
}
db.close()
NODE
}
unchanged "$old"
systemctl is-active --quiet asia-mai-backup.timer
check_site "$local_origin" "$old"
check_site "$public" "$old"
if [[ -d $release ]]; then
  [[ $(cat "$release/.approved-source") == "$bundle_sha" ]] || fail 'Existing release has wrong revision.'
  cp "$release/.bon-margins.tar.gz" "$work/bundle"
elif [[ $action == UPDATE && ! -e $release ]]; then
  curl -q -fsS --proto '=https' --max-time 90 --retry 2 \
    "https://raw.githubusercontent.com/manhnbhe283900-glitch/asia-mai-online-bestellen/$artifact_rev/deploy/debian13/receipt-margins-923fd16.tar.gz" -o "$work/bundle"
else
  fail 'No matching update to roll back.'
fi
[[ $(hash "$work/bundle") == "$bundle_sha" ]] || fail 'Archive checksum mismatch.'
tar -xzf "$work/bundle" --no-same-owner -C "$work"
[[ $(cat "$work/REVISION") == "$source_rev" ]] || fail 'Source revision mismatch.'
echo "VERIFIED SOURCE $source_rev | SHA256 OK"
(cd "$previous"; sha256sum --quiet --strict -c "$work/old.sha256")
if [[ ! -e $release ]]; then
  # The old installation remains available, including its original immutable assets.
  cp -a --reflink=auto "$previous" "$work/stage"
  cp -R "$work/files/." "$work/stage/"
  chown -Rh root:asia-mai "$work/stage"
  chmod -R u=rwX,g=rX,o= "$work/stage"
  printf '%s\n' "$bundle_sha" >"$work/stage/.approved-source"
  install -m 0600 "$work/bundle" "$work/stage/.bon-margins.tar.gz"
  (cd "$work/stage"; sha256sum --quiet --strict -c "$work/new.sha256")
  mv -T "$work/stage" "$release"
fi
(cd "$release"; sha256sum --quiet --strict -c "$work/new.sha256")
(cd "$target"; runuser -u asia-mai -- env -i PATH="$PATH" node --input-type=module -e "import './backend/app.js';import 'sharp'")
if [[ $old == "$target" ]]; then echo "ALREADY AT TARGET | $action | ORDERS ENABLED"; exit 0; fi
idle
if [[ $action == UPDATE ]]; then profile; fi
touch "$work/start"
systemctl start asia-mai-backup.service
backup=$(find /var/lib/asia-mai-backups -maxdepth 1 -type f -name 'asia-mai-*.tar.age' -newer "$work/start" -print -quit)
[[ -n $backup && -s $backup ]] || fail 'Missing fresh backup.'
age -d -i /etc/asia-mai/backup.key "$backup" | tar -tf - | grep -Fx data/manifest.json >/dev/null
# Keep a separate encrypted release and configuration backup. Never include the age private key.
install -d -m 0700 "$root/release-backups"
saved="$root/release-backups/$(basename "$backup" .tar.age)-release.tar.age"
[[ ! -e $saved ]] || fail 'Backup already exists.'
tar -C / -czf - etc/asia-mai.env etc/asia-mai/smtp.env etc/caddy/Caddyfile \
  etc/systemd/system/asia-mai.service etc/systemd/system/asia-mai.service.d \
  etc/systemd/system/asia-mai-backup.service etc/systemd/system/asia-mai-backup.timer \
  "srv/asia-mai/${old##*/}" | age -R /etc/asia-mai/backup.pub -o "$saved"
age -d -i /etc/asia-mai/backup.key "$saved" | tar -tzf - > "$work/release.list"
for file in etc/asia-mai.env etc/asia-mai/smtp.env "srv/asia-mai/${old##*/}/server.js"; do
  grep -Fxq "$file" "$work/release.list" || fail 'Incomplete release backup.'
done
echo "BACKUP OK | ${backup##*/} | ${saved##*/}"
unchanged "$old"
ln -s "$target" "$work/next"
ln -s "$old" "$work/revert"
before_accepting=$(get "$local_origin/api/availability" | node -e 'console.log(JSON.parse(require("fs").readFileSync(0)).accepting)')
idle
switching=yes
mv -Tf "$work/next" "$root/current"
systemctl restart asia-mai.service
ready || fail 'Backend did not start.'
if [[ $action == UPDATE ]]; then profile; fi
# A backend restart invalidates in-memory health until the next real device checks.
# Never synthesize station traffic, alter a pause or override the operational gate.
if [[ $before_accepting == true ]]; then
  for ((n=0;n<20;n++)); do
    if get "$local_origin/api/availability" | node -e 'process.exit(JSON.parse(require("fs").readFileSync(0)).accepting ? 0 : 1)'; then break; fi
    sleep 1
  done
  if [[ $n == 20 ]]; then echo 'CHECK DASHBOARD | waiting for operational readiness or owner pause'; fi
fi
check_site "$local_origin" "$target"
check_site "$public" "$target"
unchanged "$target"
switching=no
echo "ASIA MAI BON MARGINS $action OK | BACKUP OK | HEALTH OK | SMTP UNCHANGED | PRODUCTION_ORDERS=enabled"
