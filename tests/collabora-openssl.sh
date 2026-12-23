#!/usr/bin/env bash
# Exercise the real pinned OpenSSL configuration in an isolated build directory.
set -euo pipefail
cd "$(dirname "$0")/../shared"
engine=collabora/build/online/engine
work=$(mktemp -d "$PWD/collabora/build/openssl-test.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
cp "$engine/external/openssl/ExternalProject_openssl.mk" "$work/recipe.mk"
bash configure-collabora-openssl.sh "$work/recipe.mk"
bash configure-collabora-openssl.sh "$work/recipe.mk"
flags=$(perl -ne 'print $1 if /filter EMSCRIPTEN,\$\(OS\)\),(linux-generic32 [^)]*)\)/' "$work/recipe.mk")
[[ " $flags " == *' no-afalgeng '* && " $flags " == *' no-engine '* ]]
[[ $flags == linux-generic32\ * ]]
grep -Fq 'filter LINUX MACOSX FREEBSD ANDROID iOS EMSCRIPTEN,$(OS)' "$work/recipe.mk"
grep -Fq '$(if $(filter EMSCRIPTEN,$(OS)),CC=emcc AR=emar RANLIB=emranlib)' "$work/recipe.mk"
archive="$engine/external/tarballs/openssl-3.5.10.tar.gz"
[[ $(shasum -a 256 "$archive" | cut -d' ' -f1) == 809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03 ]]
tar -xzf "$archive" -C "$work" --strip-components=1
for patchfile in openssl-no-multilib.patch.0 configurable-z-option.patch.0 openssl-no-ipc-cmd.patch.0 system-cannot-find-path-for-move.patch.0 0001-const-up-*.patch; do
  level=0; [[ $patchfile == *.0 ]] || level=1
  for file in "$engine/external/openssl/"$patchfile; do patch -s -d "$work" -p"$level" < "$file"; done
done
cd "$work"
CC=emcc AR=emar RANLIB=emranlib ./Configure $flags no-dso no-shared no-tests no-multilib threads
perl configdata.pm --dump | grep -E 'afalgeng +\[option\]'
if grep -q 'engines/.*e_afalg\.o' Makefile; then exit 1; fi
"${GNUMAKE:-gmake}" -s -j2 build_generated
"${GNUMAKE:-gmake}" -s -j2 crypto/aes/libcrypto-lib-aes_core.o
file crypto/aes/libcrypto-lib-aes_core.o | grep WebAssembly
