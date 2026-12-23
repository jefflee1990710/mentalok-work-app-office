#!/usr/bin/env bash
# Install the official runtime separately from any existing source checkout.
set -euo pipefail
build="$(cd "$(dirname "$0")" && pwd)/collabora/build"
name=cool-wasm-2026-12-23_02-09.tar
sha256=4d5844563c0ce7e8769b34359d254ecd010a7771f3815d7c6522c0fa90ee7e01
archive=${COLLABORA_ARCHIVE:-"$build/$name"}
mkdir -p "$build"
stage=$(mktemp -d "$build/.nightly.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
if [[ -z ${COLLABORA_ARCHIVE:-} && ! -f "$archive" ]]; then
  archive="$stage/$name"
  curl -fsS --retry 3 --max-filesize 2773667840 -o "$archive" "https://pkgs.collaboraoffice.com/downloads/COOL-Wasm-Nightly/$name"
fi
if [[ $(shasum -a 256 < "$archive") != "$sha256  -" ]]; then
  echo "SHA-256 mismatch: $archive" >&2
  exit 1
fi
# The two DWARF files alone exceed the expanded runtime limit.
tar -xf "$archive" -C "$stage" --exclude='wasm/online.wasm.debug.wasm*' wasm
for asset in cool.html online.js online.wasm soffice.data soffice.data.js.metadata; do
  [[ -s "$stage/wasm/$asset" ]] || { echo "Missing $asset" >&2; exit 1; }
done
if [[ $archive == "$stage/$name" ]]; then mv "$archive" "$build/$name"; fi
bun "$(dirname "$0")/source.ts" --web-assets "$stage"
mkdir -p "$build/prebuilt"
target="$build/prebuilt/wasm"
if [[ -e $target ]]; then mv "$target" "$stage/previous"; fi
if ! mv "$stage/wasm" "$target"; then
  if [[ -d $stage/previous ]]; then mv "$stage/previous" "$target"; fi
  exit 1
fi
