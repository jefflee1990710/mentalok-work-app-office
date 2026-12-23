#!/usr/bin/env bash
# Build in the extracted monorepo; do not let upstream discover Work's Git hooks.
set -euo pipefail
cd "$(dirname "$0")/collabora/build/online"
export GIT_CEILING_DIRECTORIES="$(dirname "$PWD")"
export GNUMAKE="${GNUMAKE:-gmake}"
engine="$PWD/engine"
export npm_config_offline=true
export npm_config_audit=false
export npm_config_fund=false
for tool in emconfigure emmake emcc em++ emar emranlib "$GNUMAKE" meson ninja python3 autoreconf npm; do
  command -v "$tool" >/dev/null || { printf 'Missing build tool: %s\n' "$tool" >&2; exit 1; }
done
bash ../../../configure-collabora-openssl.sh engine/external/openssl/ExternalProject_openssl.mk
# autogen.sh canonicalizes both paths, so a symlink cannot fix spaces.
if [[ $(pwd -P) == *' '* ]]; then
  printf 'Collabora requires a physical build path without spaces.\n' >&2
  exit 1
fi
(
  cd engine
  ./autogen.sh --disable-debug --host=wasm32-local-emscripten --disable-gui \
    '--with-wasm-module=writer calc impress' --with-package-format=emscripten \
    --disable-werror --without-java --disable-fetch-external
  # The cross-build host submake does not inherit --disable-fetch-external.
  "$GNUMAKE" DO_FETCH_TARBALLS= -j4
)
# Generate the release configure script without installing upstream Git hooks.
export PYTHONPATH="$engine/solenv/bin${PYTHONPATH:+:$PYTHONPATH}"
python3 -c 'import json; print(json.load(open("../../sources.json"))["commit"][:10])' > dist_git_hash
autoreconf -i
emconfigure ./configure --disable-werror --host=wasm32-local-emscripten \
  --with-lo-sourcedir="$engine" --with-lo-builddir="$engine" \
  --with-lokit-path="$engine/include" --with-lo-path="$engine/instdir"
emmake "$GNUMAKE" -j4 CC=emcc CXX=em++
for asset in cool.html online.js online.wasm soffice.data soffice.data.js.metadata; do
  test -s "browser/dist/$asset" || { printf 'Missing artifact: %s\n' "$asset" >&2; exit 1; }
done
