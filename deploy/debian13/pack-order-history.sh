#!/bin/bash
# Build a reproducible update for V4 with the timing-badge overlay. Development host only.
set -euo pipefail
export LC_ALL=C
source_rev=3b9fc144356151103bf27a5893ac9a2de2ad0b3b
base=246c32436e4c1354caad0c8647dbe109a1da6103
ui=30d9d026f34bf553f8f604748250fd3d6a601d02
output="$PWD/deploy/debian13/history-${source_rev:0:7}.tar.gz"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/bundle/files" "$work/old" "$work/new"
for pair in "old $base" "new $source_rev"; do
  read -r which rev <<<"$pair"
  dir="$work/$which"
  git archive "$rev" backend migrations src public index.html package.json package-lock.json server.js | tar -xf - -C "$dir"
  cmp package-lock.json "$dir/package-lock.json"
  (cd "$dir"; find backend migrations server.js src/*.js -type f -print0 | sort -z | xargs -0 sha256sum) > "$work/bundle/$which.sha256"
done
tar -xOf deploy/debian13/dashboard-30d9d02.tar.gz "$ui.sha256" | sed 's@  @  dist/@' >>"$work/bundle/old.sha256"
ln -s "$PWD/node_modules" "$work/new/node_modules"
git archive "$source_rev" backend src test | tar -xf - -C "$work/bundle/files"
cd "$work/new"
env -i HOME="$work" PATH="$PATH" LANG=C.UTF-8 npm run build
find dist/assets dist/index.html -type f -print0 | sort -z | xargs -0 sha256sum >> "$work/bundle/new.sha256"
cp -R dist "$work/bundle/files/"
cd "$work/bundle"
printf '%s\n' "$source_rev" > REVISION
tar --sort=name --format=gnu --owner=0 --group=0 --numeric-owner --mtime=@0 --mode=u=rwX,go=rX \
  -cf - REVISION *.sha256 files | gzip -n -9 > "$output"
sha256sum "$output"
