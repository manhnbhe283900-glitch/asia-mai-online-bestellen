#!/bin/bash
# Development only. Build from the pinned commit, overlay only the changed app files.
set -euo pipefail
export LC_ALL=C
source_rev=b8fa644d00241de7d7c115bb421b25d69a683c36
previous=deploy/debian13/history-3b9fc14.tar.gz
echo "2aa7a7de7a98779b9d77edbf7006fc5fe545677f21832465d108c6cda89d0ba2  $previous" | sha256sum -c -
output="$PWD/deploy/debian13/post-handover-${source_rev:0:7}.tar.gz"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/bundle/files" "$work/new"
tar -xOzf "$previous" new.sha256 > "$work/bundle/old.sha256"
git archive "$source_rev" backend migrations src public index.html package.json package-lock.json server.js \
  seed/delivery-cutoffs.json deploy/debian13/post-handover-settings.js | tar -xf - -C "$work/new"
cmp package-lock.json "$work/new/package-lock.json"
git archive "$source_rev" backend/db.js backend/email.js backend/validate.js src/Checkout.jsx src/admin.css \
  src/admin/Settings.jsx src/admin/vi.json src/times.js src/receipt.js seed/delivery-cutoffs.json \
  deploy/debian13/post-handover-settings.js | tar -xf - -C "$work/bundle/files"
ln -s "$PWD/node_modules" "$work/new/node_modules"
cd "$work/new"
env -i HOME="$work" PATH="$PATH" LANG=C.UTF-8 npm run build
find backend migrations server.js src/*.js seed/delivery-cutoffs.json deploy/debian13/post-handover-settings.js \
  dist/assets dist/index.html -type f -print0 | sort -z | xargs -0 sha256sum > "$work/bundle/new.sha256"
cp -R dist "$work/bundle/files/"
cd "$work/bundle"
printf '%s\n' "$source_rev" > REVISION
tar --sort=name --format=gnu --owner=0 --group=0 --numeric-owner --mtime=@0 --mode=u=rwX,go=rX \
  -cf - REVISION *.sha256 files | gzip -n -9 > "$output"
sha256sum "$output"
