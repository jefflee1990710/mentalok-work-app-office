#!/usr/bin/env bash
# Build in the extracted monorepo; do not let upstream discover Work's Git hooks.
set -euo pipefail
cd "$(dirname "$0")/collabora/build/online"
export GIT_CEILING_DIRECTORIES="$(dirname "$PWD")"
export GNUMAKE="${GNUMAKE:-gmake}"
engine="$PWD/engine"
for tool in emconfigure emmake emcc em++ "$GNUMAKE" meson ninja; do
  command -v "$tool" >/dev/null || { printf 'Missing build tool: %s\n' "$tool" >&2; exit 1; }
done
(
  cd engine
  ./autogen.sh --disable-debug --host=wasm32-local-emscripten --disable-gui \
    '--with-wasm-module=writer calc impress' --with-package-format=emscripten \
    --disable-werror --without-java --disable-fetch-external
  # The cross-build host submake does not inherit --disable-fetch-external.
  "$GNUMAKE" DO_FETCH_TARBALLS= -j4
)
./autogen.sh
emconfigure ./configure --disable-werror --host=wasm32-local-emscripten \
  --with-lokit-path="$engine/include" --with-lo-path="$engine/instdir" --with-lo-builddir="$engine"
emmake "$GNUMAKE" -j4 CC=emcc CXX=em++
for asset in cool.html online.js online.wasm soffice.data soffice.data.js.metadata; do
  test -s "browser/dist/$asset" || { printf 'Missing artifact: %s\n' "$asset" >&2; exit 1; }
done
