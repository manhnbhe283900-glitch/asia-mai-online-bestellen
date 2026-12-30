#!/bin/bash
# V4 storefront. Only new immutable assets and an atomic replacement of dist/index.html.
set -Eeuo pipefail
set +x
umask 077
export PATH=/opt/asia-mai-node/bin:/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
die(){ echo "STOP: $*" >&2; exit 1; }
trap 'echo "STOP at line $LINENO" >&2' ERR
[[ $EUID == 0 ]] || die 'Run as root'
[[ $# == 1 ]] || die 'Use --update or --rollback'
case "$1" in --update|--rollback) action=$1 ;; *) die 'Use --update or --rollback' ;; esac
exec 9>/run/lock/asia-mai-dashboard.lock
flock -n 9 || die 'Another update is running'
root=/srv/asia-mai
live=$(readlink -e "$root/current")
base=$(basename "$live")
[[ -L $root/current && "$live" == "$root/$base" ]] || die 'Unknown installation'
rev=$base
case "$base" in
  923fd16b545188f7df37c616a0fd43f80005fe7d) v=0; original=14cb506b196cf6674558758367657de8f0a5870ab86f3ef12850ba853e7289fb ;;
  b8fa644d00241de7d7c115bb421b25d69a683c36) v=1; original=5492c79aa9c0677ed90012437f49d3246fc2d59d5c0145a6b8d2ca931a34bc53 ;;
  3b9fc144356151103bf27a5893ac9a2de2ad0b3b) v=2; original=5fc828eea94c6985b66dc0f0201bea43ea6a434ca96659aaea4a35912ddfc922 ;;
  246c32436e4c1354caad0c8647dbe109a1da6103) v=4; rev=30d9d026f34bf553f8f604748250fd3d6a601d02; original=77ae368a2a465c58ccc132d739a5bb95ed61d8559239493f5d7a4738b5265b95 ;;
  *) die "Unrecognized V4 release $base. No change." ;;
esac
repo=https://raw.githubusercontent.com/manhnbhe283900-glitch/asia-mai-online-bestellen
patch=ce9b1c582ff4992260d0295a93765a8af34116f4
dist=$live/dist
index=$dist/index.html
save=$root/release-backups/checkout-$base-$patch
[[ -f $index && ! -L $index && -d $dist/assets && ! -L $dist && ! -L $dist/assets ]] || die 'Missing storefront'
hash(){ sha256sum "$1" | cut -d' ' -f1; }
active(){
  [[ $(readlink -e "$root/current") == "$live" ]] || die 'Release changed'
  systemctl is-active --quiet asia-mai.service || die 'Service offline'
}
get(){ curl -q --max-time 20 --retry 2 -fsS -H 'Cache-Control: no-cache' "$1"; }
check(){
  local origin entry shop admin
  entry=$(grep -oE 'assets/index-[a-zA-Z0-9_-]+\.js' "$index")
  [[ $entry =~ ^assets/index-[a-zA-Z0-9_-]+\.js$ ]] || die 'Invalid entry'
  shop=$(grep -oE 'assets/Shop-[a-zA-Z0-9_-]+\.js' "$dist/$entry" | sort -u)
  admin=$(grep -oE 'assets/Admin-[a-zA-Z0-9_-]+\.js' "$dist/$entry" | sort -u)
  [[ $shop =~ ^assets/Shop-[a-zA-Z0-9_-]+\.js$ && $admin =~ ^assets/Admin-[a-zA-Z0-9_-]+\.js$ ]] || die 'Invalid chunks'
  if [[ $1 == new ]]; then
    grep -Fq 'asia-mai.customer.v1' "$dist/$shop" && grep -Fq 'data-previous-order' "$dist/$shop" || die 'Suggestion UI missing'
  fi
  for origin in http://127.0.0.1:3000 https://asiamai-meckelfeld.de; do
    get "$origin/api/health" | node -e 'if(JSON.parse(require("fs").readFileSync(0)).ok!==true)process.exit(1)'
    get "$origin/api/availability" | node -e 'if(JSON.parse(require("fs").readFileSync(0)).releaseLocked!==false)process.exit(1)'
    get "$origin/" | cmp - "$index"
    for asset in "$entry" "$shop" "$admin"; do
      get "$origin/$asset" | cmp - "$dist/$asset"
    done
    echo "HEALTH OK | $origin | $shop"
  done
}
active
before=$(hash "$index")
echo "V4 $base | index $before"
state=old
if [[ $before != "$original" ]]; then
  [[ -f $save/updated.html && $(hash "$save/updated.html") == "$before" && $(hash "$save/original.html") == "$original" ]] || die 'Unrecognized live UI. No files replaced.'
  state=new
fi
check "$state"
if [[ $action == --update && $state == new ]]; then echo 'ASIA MAI AUTOFILL OK | already installed'; exit 0; fi
if [[ $action == --rollback && $state == old ]]; then echo 'ASIA MAI ROLLBACK OK | already original'; exit 0; fi
work=$(mktemp -d "$root/.checkout.XXXXXXXX")
swapping=no
cleanup(){
  local rc=$?
  trap - EXIT INT TERM HUP ERR
  if [[ $swapping == yes ]]; then
    if [[ $(hash "$index") == "$after" ]] && mv -Tf "$work/revert" "$index"; then
      echo 'RESTORED PREVIOUS INDEX'
      echo 'Check public connectivity and service before retrying.'
    else
      echo 'Inspect current index before retrying.'
    fi
  fi
  if [[ $work == "$root"/.checkout.???????? ]]; then rm -rf -- "$work"; fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
put(){ install -m 0640 -o root -g asia-mai "$1" "$2"; }
put "$index" "$work/revert"
if [[ $action == --rollback ]]; then
  put "$save/original.html" "$work/next"
  expected=old
  after=$original
else
  [[ $(df -Pk "$root" | awk 'END{print $4}') -gt 550000 ]] || die 'Need 550 MB free'
  install -d -m 0700 "$save"
  if [[ ! -e $save/original.html ]]; then install -m 0600 "$index" "$save/original.html"; fi
  [[ $(hash "$save/original.html") == "$original" ]] || die 'Backup mismatch'
  echo 'BACKUP OK | Original page and its assets retained'
  b=$work/build
  mkdir -p "$b/src/admin"
  awk -v v="$v" 'index($1,v)>0 {print $2 "  " $3}' >"$work/inputs" <<'FILES'
0124 06327421679614abb06ee24782c8bee864a9b345e11ee78a5fac8a3937189dba  src/admin/ui.jsx
01 08e5fd1dedc22843bb4f50a923bb17a8fd2db906fce2e9c6657abece2de27876  src/times.js
0124 096772da63d12d4ea4343389774623893284d42930537dad42faf8f49a630ab8  src/main.jsx
0124 0dbef2ca105f649b408ce1976cb8ac0eded1a7691c92863e04654fc8a0b90840  src/admin/ClearHistory.jsx
0 0df14876ca70f37bc3d74507a0451157a4370fbecd7b0ce05f1c62aa186aeb9d  src/admin/vi.json
0124 1a3c7b07358176c774450e22cb72baeafef80041ddc5b2ac41e0490460eb89b9  src/PickupReply.jsx
0124 1c2b87def253e46e9edda05ccd440eedd88c73034d7e54aad4faa05fbfc2f9ea  package.json
0124 1e0373b95f15bcdf1826f3421c61852c8c40c815494bb06ca059f0039026068f  src/admin/Station.jsx
4 22d678ea8169d55c00d6e2bd9fdbfaf55c3cb5b96434df106c9d2cb8b82b2b72  src/admin/Orders.jsx
2 2568eac87af1e685d3bdbf4d7d93ecf5e9c502c139738d8d399ca6730a00089f  src/admin/vi.json
0 28de5ed891ae6a442bce1a75534d1c1506cb854f092c4ccaa09d4ad641917797  src/admin.css
0124 2c760eca251c11be68c9f149e5a7108b4d48c598c01429a31b74ff6f2d9348f9  src/checkout.css
0124 2f150f7d88b3422e25a69a9003caae474caad2ab44715e1ab1f2c89c58c15f8c  src/admin/i18n.js
0124 348a2e33984008913c2aa2c09472c1b61b28eba909c0136c49bcb009967cba48  src/admin/api.js
0 34d602f13bd7ef3c3078e490c728c0511d28912847a75743c7a33d4cbbaf07f3  src/admin/Settings.jsx
0124 3ad648ad64e36d235c28acd87ad6e83acba3b3347b5d58903da2ee6e0ebd664b  src/admin/Media.jsx
012 4060c35c4caaef6cafbdd8d4e24b364ca792d8e5c6fc8af19a70302de0adf560  src/admin/OrderHistory.jsx
0124 4738eb9e41ac7bd05f6fe3387bcc245a7b62cd69043b06bf65468a5466f2a00f  src/prices.js
0124 4898045cd140e5fe4fab17a2abcbdc7fc7eded70c9782f89d1b957bae4f76876  src/disclosures.js
01 4babfc5fd08f992a9b08a28365e6686e050150d760aaf2730d0a45809dda083a  src/Checkout.jsx
4 529fac0c114d05af94559518f76cbbc3906c08314cbdfab0d2b1e401bc2e9887  src/Admin.jsx
24 565b45b6a13cc428146a362783982dd9ec175ee1cdc44d56ef9e7fc3b2aacb86  src/Checkout.jsx
0124 577b4969d807a849f5f901f2f08af81324520959faccf32d8248a786b236cc43  package-lock.json
24 5bda77325a8fc5253366b032123344dbf185d42b8c14fc236418624c0083496b  src/admin/Settings.jsx
0124 650665908a4bf5370850d0c206d2200c311d40a282d49173ce2fabd9ee92ebce  src/admin/PrintHistory.jsx
012 6bc4e899d8a32b0313c73c2502095ff904d5d938fff586fe86eaa6a7c9cba815  src/Admin.jsx
012 87e012fdd5e13a6e0868775b75fb6996e2906768e98dabd445a04aea3087f464  src/admin/Orders.jsx
0 930a4e426a6e001ed9d4186e4fe822c2344503c0a530d09da500d5252b596fdd  src/receipt.js
24 9e8b46a0842f415d4c019c38e0b4929dd2f1631649b43f6c5d392d2c1cd57dab  src/receipt.js
4 a741582d58ea38b7fa6222a72ad2d481617f2be52539888d41b996bff3e11b0f  src/admin.css
0124 a8327caedd6907661839d94e2bf47a326f3073654457fe118992d977c67b2edf  src/admin/Legal.jsx
0124 b1649900250e511935e23c3c6b61a0ed44a8658693a2c45bb9142a297cc4e062  src/Shop.jsx
1 b1fccc16e00bcba3b006ff11acb48b470630bdabfab2dbb164df24a6dcaacae5  src/receipt.js
0124 bc78539e04e45eba98f448027b0f722e8424bdeab48375563ee94c1d1a9de0ec  src/admin/InstallDashboard.jsx
0124 d109d8dd88cc4d204e14324c4d3ad09256ab470bf62c2a7bfbd0716f884a362f  src/Disclosure.jsx
1 d747d8d8ec377591d2eabd6a5433ff157e8ec914b04d05694f2379f4de41e0c5  src/admin.css
1 d9363db163b418b84718de74f18f727c5a00e23b17870e7a0cb48e677ede1afd  src/admin/Settings.jsx
4 de346aee7cd9a4747b8ad1e73e6b6cea4f7d5e845f2f9e6ed12ce77a35592e8c  src/admin/vi.json
24 e6382d5c7482a45a432b0a86f463f2b30373f9feb92f4463632c1791a32d3b5c  src/times.js
2 e8cf8f02b192749bfa59ad0ae19d326a4133e93e573b52315dc9d0b79b374c6b  src/admin.css
1 e9db6adfe8764dbfec110906f019b2a36065bb5d87d6f8aa7b557ae425af8ef7  src/admin/vi.json
0124 ed3894f9485d39f60c3ca1d1d3a19a4dc525031c82ea7abc75127b517b5d6a90  src/shop.css
0124 f0e0e1e91df87086ff56fd9f2b5ce7b9f7109201c785b366c67e4dbb3a870894  src/admin/alerts.js
0124 f3835552aec03adb4bb6c9c4ccdeaa38de1e0ad0de161c6537c06c6ed33cdac3  src/base.css
0124 f7f7313f4f89009779aac3771be55251d1ca7563e9c37ef920d78be2d2aed6e6  src/admin/Catalog.jsx
0124 fbaca132f2f93fd467b0da8d39a8c289a3669528a7b8bb621536439a8267333c  index.html
FILES
  echo 'Preparing verified V4 sources'
  while read -r sha file; do
    if [[ -f $live/$file && ! -L $live/$file && $(hash "$live/$file") == "$sha" ]]; then
      cp "$live/$file" "$b/$file"
    else
      get "$repo/$rev/$file" > "$b/$file"
    fi
  done <"$work/inputs"
  (cd "$b" && sha256sum --strict --quiet -c "$work/inputs")
  get "$repo/$patch/src/Checkout.jsx" >"$work/updated.jsx"
  [[ $(hash "$work/updated.jsx") == fb7d8cae36d7bb543155e4d96eeface4e0a62177bf406b7eed8aca0dd5b64c00 ]] || die 'Checkout checksum mismatch'
  # Preserve older V4 scheduling imports and cutoff behaviour. Only the form and submit logic differ.
  node - "$b/src/Checkout.jsx" "$work/updated.jsx" <<'NODE'
const fs=require('node:fs'), [file,patch]=process.argv.slice(2)
const [old,updated]=[file,patch].map(f=>fs.readFileSync(f,'utf8'))
const marker='const emptyCustomer = '
if([old,updated].some(s=>s.split(marker).length!==2))throw Error('Checkout mismatch')
fs.writeFileSync(file,old.slice(0,old.indexOf(marker))+updated.slice(updated.indexOf(marker)))
NODE
  echo 'SOURCE OK | Building storefront'
  chmod 0711 "$work"
  chown -R nobody:nogroup "$b"
  # Build as an unprivileged user with a temporary home. No application credentials.
  (cd "$b"; runuser -u nobody -- env -i PATH="$PATH" HOME="$b" npm_config_cache="$b/.cache" \
    /bin/bash -ec 'umask 022; npm ci --include=dev --include=optional --ignore-scripts --no-audit --no-fund --fetch-retries=1; ./node_modules/.bin/vite build --logLevel warn')
  chmod 0700 "$work"
  out=$b/dist
  [[ -d $out && ! -L $out && -d $out/assets && ! -L $out/assets && -f $out/index.html && ! -L $out/index.html ]] || die 'Invalid build'
  grep -Fq '<html lang="de">' "$out/index.html"
  grep -Fq 'data-previous-order' "$out"/assets/Shop-*.js
  grep -Fq 'asia-mai.customer.v1' "$out"/assets/Shop-*.js
  node --check "$out"/assets/Shop-*.js
  active
  for file in "$out"/assets/*; do
    name=$(basename "$file")
    [[ -f $file && ! -L $file && $name =~ ^[a-zA-Z0-9_.-]+\.(js|css|woff|woff2|webp|svg|png)$ ]] || die 'Unexpected asset'
    dest=$dist/assets/$name
    if [[ -e $dest || -L $dest ]]; then
      [[ ! -L $dest ]] && cmp -s "$file" "$dest" || die "Asset collision: $name"
    else
      put "$file" "$work/asset"
      ln "$work/asset" "$dest"
      rm "$work/asset"
    fi
  done
  put "$out/index.html" "$work/next"
  after=$(hash "$work/next")
  [[ $after != "$before" ]] || die 'Unchanged build'
  install -m 0600 "$work/next" "$save/updated.html"
  expected=new
fi
active
[[ $(hash "$index") == "$before" && $(hash "$work/next") == "$after" ]] || die 'Concurrent change'
swapping=yes
mv -Tf "$work/next" "$index"
check "$expected"
active
swapping=no
if [[ $expected == new ]]; then echo 'ASIA MAI AUTOFILL OK | NO RESTART'; else echo 'ASIA MAI ROLLBACK OK'; fi
