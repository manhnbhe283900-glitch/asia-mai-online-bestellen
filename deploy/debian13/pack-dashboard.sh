#!/bin/bash
# Rebuild the static UI delta from tracked files only, with npm ci already installed.
# Run from the repository root on the build machine, never on a production server.
set -euo pipefail
export LC_ALL=C
source_rev=30d9d026f34bf553f8f604748250fd3d6a601d02
base=246c32436e4c1354caad0c8647dbe109a1da6103
output="$PWD/deploy/debian13/dashboard-${source_rev:0:7}.tar.gz"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
bundle="$work/bundle"
mkdir "$bundle"
for rev in "$base" "$source_rev"; do
  mkdir "$work/$rev"
  git archive "$rev" src public index.html package.json package-lock.json | tar -xf - -C "$work/$rev"
  cmp package-lock.json "$work/$rev/package-lock.json"
  ln -s "$PWD/node_modules" "$work/$rev/node_modules"
  (
    cd "$work/$rev"
    env -i HOME="$work" PATH="$PATH" LANG=C.UTF-8 npm run build
    cd dist
    find assets index.html -type f -print0 | sort -z | xargs -0 sha256sum > "$bundle/$rev.sha256"
  )
done
cd "$work/$source_rev/dist"
mkdir "$bundle/assets"
cp index.html "$bundle/"
for f in assets/*; do
  if [[ -e "$work/$base/dist/$f" ]]; then
    cmp "$f" "$work/$base/dist/$f"
  else
    cp "$f" "$bundle/assets/"
  fi
done
cd "$bundle"
printf '%s\n' "$source_rev" > REVISION
tar --sort=name --format=gnu --owner=0 --group=0 --numeric-owner --mtime=@0 --mode=u=rwX,go=rX \
  -cf - REVISION *.sha256 index.html assets | gzip -n -9 > "$output"
sha256sum "$output"
