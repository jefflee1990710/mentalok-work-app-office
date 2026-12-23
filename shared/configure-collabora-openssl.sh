#!/usr/bin/env bash
# Only the extracted WASM recipe needs to exclude Linux kernel AF_ALG.
set -euo pipefail
python3 - "$1" <<'PY'
from pathlib import Path
import sys
recipe = Path(sys.argv[1])
text = recipe.read_text()
old = '$(if $(filter EMSCRIPTEN,$(OS)),no-engine no-dso no-dgram no-srtp no-err no-ocsp no-psk no-ts no-asm)'
# Avoid ./config host detection: wasm32 needs the generic 32-bit ABI.
new = old.replace('no-engine', 'linux-generic32 no-engine')[:-1] + ' no-afalgeng)'
selector = 'filter LINUX MACOSX FREEBSD ANDROID iOS,$(OS)'
configure = '\t\t\t./Configure,'
updated = text
for before, after in (
    (old, new),
    (selector, selector.replace('iOS,', 'iOS EMSCRIPTEN,')),
    (configure, '\t\t\t$(if $(filter EMSCRIPTEN,$(OS)),CC=emcc AR=emar RANLIB=emranlib) ./Configure,'),
):
    if text.count(before) + text.count(after) != 1:
        sys.exit('Unexpected Collabora OpenSSL recipe; review the pinned WASM flags')
    updated = updated.replace(before, after)
if text != updated:
    recipe.write_text(updated)
PY
