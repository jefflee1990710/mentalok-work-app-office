#!/usr/bin/env bash
# Run in a dedicated, unpacked Collabora source tree with Emscripten on PATH.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
cd "${1:?Expected the extracted Online source directory}"
core="$PWD/engine"
jobs=${JOBS:-6}
[[ -x "$core/autogen.sh" && -x ./autogen.sh && "$PWD" != *' '* ]] || { echo 'Use an Online source path without spaces' >&2; exit 1; }
(
  cd "$core"
  # Debug symbols for all three modules can exceed Chromium's WASM limit.
  ./autogen.sh --with-distro=CPWASM-LOKit --with-wasm-module="calc writer impress" \
    --disable-debug --without-java --disable-pdfium --with-parallelism="$jobs"
  for flag in ENABLE_WASM_STRIP_BASIC_DRAW_MATH_IMPRESS ENABLE_WASM_STRIP_CALC ENABLE_WASM_STRIP_WRITER; do
    grep -Fxq "export $flag=" config_host.mk || { echo "Unexpected core setting: $flag" >&2; exit 1; }
  done
  make -r -j"$jobs"
)
./autogen.sh
emconfigure ./configure --disable-werror --disable-debug --with-lokit-path="$core/include" \
  --with-lo-path="$core/instdir" --with-lo-sourcedir="$core" --with-lo-builddir="$core" --host=wasm32-local-emscripten
# Keep Binaryen memory bounded during the combined engine link.
export BINARYEN_CORES=2
emmake make -C wasm -j1 CC=emcc CXX=em++ CXXFLAGS="-O2 -g0 -std=c++20" online.js
emmake make -r -j"$jobs" CC=emcc CXX=em++
python3 "$scripts/cowasm-dialogs.py"
for file in cool.html online.js online.wasm soffice.data soffice.data.js.metadata; do
  test -s "browser/dist/$file" || { echo "Missing $file" >&2; exit 1; }
done
