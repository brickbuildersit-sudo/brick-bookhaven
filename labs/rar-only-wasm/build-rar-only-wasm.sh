#!/usr/bin/env bash
# PROPOSED LAB ONLY. Run inside verified Emscripten6.0.6 digest-pinned container.
# Public source tarball and fresh writable output directory are only inputs.
set -euo pipefail
ARCHIVE="${1:?libarchive 3.8.12 official source tar.gz}"
OUT="${2:?fresh lab output directory}"
[[ ! -e "$OUT" ]] || { echo 'Output must not already exist'; exit 2; }
for exe in emcc emcmake cmake sha256sum tar; do command -v "$exe" >/dev/null || { echo "BLOCKED: missing $exe"; exit 2; }; done
if command -v ninja >/dev/null;then GENERATOR=Ninja; BUILD_TOOL=ninja; elif command -v make >/dev/null;then GENERATOR='Unix Makefiles'; BUILD_TOOL=make;else echo 'BLOCKED: pinned image lacks ninja and make';exit 2;fi
emcc --version | head -1 | grep -F '6.0.6' >/dev/null || { echo 'Unexpected Emscripten version'; exit 2; }
printf '%s  %s\n' '6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454' "$ARCHIVE" | sha256sum -c -
mkdir -p "$OUT"; OUT=$(realpath "$OUT")
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
export SOURCE_DATE_EPOCH=946684800 TZ=UTC LC_ALL=C.UTF-8
export EM_CACHE="$work/emcache"; mkdir -p "$EM_CACHE"
tar -xzf "$ARCHIVE" -C "$work"
src="$work/libarchive-3.8.12"; build="$work/build"
# WASM Zoo 041f5fc1 recipe: same JS ABI, no zlib/bzip2 ports, no unused tools.
# RAR input restriction at the API layer is a distinct gate.
LINK_FLAGS="-O3 -sMODULARIZE=1 -sEXPORT_NAME=createLibarchiveCore -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=67108864 -sMAXIMUM_MEMORY=2147483648 -sFORCE_FILESYSTEM=1 -sENVIRONMENT=web,worker -sINCOMING_MODULE_JS_API=wasmBinary,locateFile,print,printErr -sEXPORTED_RUNTIME_METHODS=FS,callMain"
emcmake cmake -S "$src" -B "$build" -G "$GENERATOR" \
 -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DENABLE_TEST=OFF \
 -DENABLE_INSTALL=OFF -DENABLE_WERROR=OFF \
 -DENABLE_OPENSSL=OFF -DENABLE_MBEDTLS=OFF -DENABLE_NETTLE=OFF \
 -DENABLE_LIBB2=OFF -DENABLE_LIBGCC=OFF -DENABLE_LZ4=OFF -DENABLE_LZO=OFF \
 -DENABLE_LZMA=OFF -DENABLE_ZSTD=OFF -DENABLE_ZLIB=OFF -DENABLE_BZip2=OFF \
 -DENABLE_LIBXML2=OFF -DENABLE_WIN32_XMLLITE=OFF -DENABLE_EXPAT=OFF \
 -DENABLE_PCREPOSIX=OFF -DENABLE_PCRE2POSIX=OFF -DPOSIX_REGEX_LIB=LIBC \
 -DENABLE_ACL=OFF -DENABLE_XATTR=OFF -DENABLE_ICONV=OFF -DENABLE_CNG=OFF \
 -DENABLE_TAR=ON -DENABLE_CPIO=OFF -DENABLE_CAT=OFF -DENABLE_UNZIP=OFF \
 -DCMAKE_EXPORT_COMPILE_COMMANDS=ON -DCMAKE_C_FLAGS="-O3" \
 -DCMAKE_EXE_LINKER_FLAGS="$LINK_FLAGS"
grep -E '^ENABLE_(ZLIB|BZip2):BOOL=OFF$' "$build/CMakeCache.txt" | tee "$OUT/codec-flags.txt"
[[ $(wc -l < "$OUT/codec-flags.txt") = 2 ]]
cmake --build "$build" --parallel 2 --target bsdtar --verbose 2>&1 | tee "$OUT/link-commands.txt"
if grep -E -- "(-sUSE_(ZLIB|BZIP2)=1|[/ ]lib(z|bz2)\.a[[:space:]])" "$OUT/link-commands.txt"; then echo "Unexpected external codec linkage"; exit 1; fi
js="$build/bin/bsdtar.js"; [[ -s "$js" ]] || js="$build/bin/bsdtar"
if [[ "$js" = *.js ]];then wasm="${js%.js}.wasm";else wasm="$js.wasm";fi
test -s "$js"; test -s "$wasm"
cp "$js" "$OUT/bsdtar-core.js"; cp "$wasm" "$OUT/bsdtar-core.wasm"
cp "$src/COPYING" "$OUT/LICENSE"
grep -E '^(BUILD_SHARED_LIBS|ENABLE_|POSIX_REGEX_LIB:)' "$build/CMakeCache.txt" > "$OUT/CMake-flags.txt"
cp "$build/compile_commands.json" "$OUT/"
emcc --version > "$OUT/toolchain.txt"; cmake --version >> "$OUT/toolchain.txt"; "$BUILD_TOOL" --version >> "$OUT/toolchain.txt"
(cd "$OUT"; sha256sum bsdtar-core.js bsdtar-core.wasm LICENSE CMake-flags.txt compile_commands.json toolchain.txt link-commands.txt > sha256.txt)
echo 'BUILT LAB ONLY: pending reproducibility, symbol review and RAR integration tests'
