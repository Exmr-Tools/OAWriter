#!/usr/bin/env bash
# Build the web version of our WordCraft copy (../wordcraft, branch oawriter) and put it in
# public/wordcraft/, in place of the published 0.19.1 build. The built files are committed (the site
# is deployed from the repository): rerun this after every WordCraft change, and commit the result.
#
# The build is public, so it names no local paths: the compiler's file paths (in panic messages)
# start at ~ instead of the home folder, and VERSION gives the copy's commit, not where it is.
#
#   npm run wc:sync          release build (slower to build, smaller and faster to load)
#   npm run wc:sync -- --dev development build (quicker to build)
#
# WORDCRAFT_DIR overrides where the copy is (default: ../wordcraft next to this repo).
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
wc="${WORDCRAFT_DIR:-$here/../wordcraft}"
out="$here/public/wordcraft"
mode=(--release)
[[ "${1:-}" == "--dev" ]] && mode=()

[[ -f "$wc/apps/wordcraft-web/Trunk.toml" ]] || { echo "No WordCraft copy at $wc (set WORDCRAFT_DIR)" >&2; exit 1; }
[[ -f "$HOME/.cargo/env" ]] && . "$HOME/.cargo/env"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "Building WordCraft from $wc (${mode[*]:-dev})…"
# --remap-path-prefix: dependencies' sources live under ~/.cargo, and their paths are compiled into
# panic messages. (Our own crates' paths are already relative to the workspace.)
(cd "$wc/apps/wordcraft-web" && RUSTFLAGS="--remap-path-prefix=$HOME=~" trunk build "${mode[@]}" --filehash false --dist "$tmp")

if LC_ALL=C grep -q -F "$HOME" "$tmp/wordcraft-web_bg.wasm" "$tmp/wordcraft-web.js"; then
  echo "The build still contains $HOME: not copying it" >&2
  exit 1
fi

for f in wordcraft-web.js wordcraft-web_bg.wasm; do
  [[ -f "$tmp/$f" ]] || { echo "The build has no $f" >&2; exit 1; }
done

# Replace the previous build (published or ours): its JS glue, wasm and wasm-bindgen snippets.
rm -f "$out"/wordcraft-web*.js "$out"/wordcraft-web*_bg.wasm
rm -rf "$out/snippets"
cp "$tmp/wordcraft-web.js" "$tmp/wordcraft-web_bg.wasm" "$out/"
[[ -d "$tmp/snippets" ]] && cp -R "$tmp/snippets" "$out/snippets"

# The licences this build carries, as upstream's web package gathers them (packaging/env.sh), plus
# the fonts it embeds (assets/fonts). No craft-fonts faces: CRAFT_FONTS_DIR isn't set, so none are
# built in.
rm -rf "$out/licenses"
mkdir -p "$out/licenses"
for f in LICENSE-MIT LICENSE-APACHE NOTICE ATTRIBUTION.md; do
  [[ -f "$wc/$f" ]] && cp "$wc/$f" "$out/licenses/"
done
cp "$wc"/assets/fonts/OFL-*.txt "$out/licenses/"

commit="$(git -C "$wc" rev-parse --short HEAD)"
# The WordCraft release our copy is based on (the workspace version), shown in the welcome dialog.
base="$(sed -n 's/^version = "\(.*\)"/\1/p' "$wc/Cargo.toml" | head -1)"
branch="$(git -C "$wc" rev-parse --abbrev-ref HEAD)"
dirty="$(git -C "$wc" status --porcelain | grep -q . && echo ' + uncommitted changes' || true)"
{
  echo "WordCraft web build from our copy (OAWriter_local)"
  echo "Based on: WordCraft $base"
  echo "Source: our WordCraft copy (private), branch $branch at $commit$dirty"
  echo "Built: $(date -u +%Y-%m-%dT%H:%M:%SZ) (${mode[*]:-dev})"
  echo "Our changes to WordCraft: docs/oawriter.md in that repo"
  echo "License: MIT OR Apache-2.0 (licenses/)"
  echo
  echo "sha256:"
  (cd "$out" && shasum -a 256 wordcraft-web.js wordcraft-web_bg.wasm)
} > "$out/VERSION"

echo "Done: $(du -h "$out/wordcraft-web_bg.wasm" | cut -f1) wasm from $branch@$commit$dirty"
