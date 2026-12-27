#!/usr/bin/env bash
# Pinned public source build, experimental auto/folio candidate only. No downloads by this script.
# Inputs are manually acquired, checksum-pinned from official source, and reviewed.
# Do not promote resulting core before full G18 scan, Android and parity gates.
set -euo pipefail
die(){ echo "BLOCKED: $*" >&2; exit 2; }
for tool in emcc em++ emcmake cmake make git sha256sum llvm-nm llvm-objdump; do
 command -v "$tool" >/dev/null || die "missing $tool"
done
emcc --version | head -1 | grep -F '3.1.38' >/dev/null || die 'SDK must be exact 3.1.38'
: "${OCR_OCI_DIGEST:?Host must verify the official pulled image digest before invoking this script}"
[[ "$OCR_OCI_DIGEST" == "sha256:15d726ba7c5965f2f6dfb50da3e8c8d42ae06ac1e941c7a0df45711fce81f827" ]] || die "unexpected OCI digest"
# This variable is an assertion, not attestation; host must verify actual image.
: "${LEPT_SOURCE:?Supply exact Leptonica checkout}"
: "${TESS_SOURCE:?Supply exact Tesseract checkout}"
: "${OUTPUT_ROOT:?Supply an empty lab output directory}"
LEPT_COMMIT=c493a776e6bc6cfb1d8d15152a0b74f3d15b33fd
TESS_COMMIT=fd17c671c51d6f752f5497345b8cd789297042a6 # latest signed-tag upstream, new candidate, NOT_RUN
for spec in "$LEPT_SOURCE:$LEPT_COMMIT" "$TESS_SOURCE:$TESS_COMMIT"; do
 source_dir=${spec%:*};commit=${spec##*:}
 [[ "$(git -C "$source_dir" rev-parse HEAD)" == "$commit" ]] || die "source revision mismatch $source_dir"
 [[ -z "$(git -C "$source_dir" diff --name-only)" ]] || die "source not clean"
 [[ -z "$(git -C "$source_dir" diff --cached --name-only)" ]] || die "source index not clean"
 [[ -z "$(git -C "$source_dir" status --porcelain --untracked-files=all)" ]] || die "untracked sources"
done
LEPT_SOURCE=$(realpath "$LEPT_SOURCE");TESS_SOURCE=$(realpath "$TESS_SOURCE")
bridge=$(realpath "$(dirname "$0")/raw-bridge.cpp")
mkdir -p "$OUTPUT_ROOT"
[[ -z "$(ls -A "$OUTPUT_ROOT")" ]] || die "output root not empty"
OUTPUT_ROOT=$(realpath "$OUTPUT_ROOT")
export SOURCE_DATE_EPOCH=1770000000 LC_ALL=C TZ=UTC ZERO_AR_DATE=1
emcc --version; cmake --version; llvm-nm --version
# Prevent host pkg-config libraries from silently leaking into a cross-build.
mkdir -p "$OUTPUT_ROOT/empty-pkgconfig"
export PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR="$OUTPUT_ROOT/empty-pkgconfig"
for variant in plain; do
 root="$OUTPUT_ROOT/$variant";prefix="$root/prefix";mkdir -p "$root"
 flags="-O3 -ffile-prefix-map=$LEPT_SOURCE=/src/leptonica -ffile-prefix-map=$TESS_SOURCE=/src/tesseract -ffile-prefix-map=$root=/build"
 if [[ "$variant" == simd ]]; then flags="$flags -msimd128";fi
 # Explicit modern and legacy toggles plus CMake package disable. Config/header
 # AND final link proof are mandatory; unknown flags cannot count as success.
 emcmake cmake -S "$LEPT_SOURCE" -B "$root/lept" \
  -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_C_FLAGS="$flags" -DCMAKE_CXX_FLAGS="$flags" -DBUILD_SHARED_LIBS=OFF \
  -DBUILD_PROG=OFF -DBUILD_TESTS=OFF -DENABLE_PNG=OFF -DENABLE_JPEG=OFF \
  -DENABLE_TIFF=OFF -DENABLE_GIF=OFF -DENABLE_WEBP=OFF -DENABLE_OPENJPEG=OFF -DENABLE_ZLIB=OFF \
  -DLIBWEBP_SUPPORT=OFF -DOPENJPEG_SUPPORT=OFF \
  -DCMAKE_DISABLE_FIND_PACKAGE_PNG=TRUE -DCMAKE_DISABLE_FIND_PACKAGE_JPEG=TRUE \
  -DCMAKE_DISABLE_FIND_PACKAGE_TIFF=TRUE -DCMAKE_DISABLE_FIND_PACKAGE_GIF=TRUE \
  -DCMAKE_DISABLE_FIND_PACKAGE_WebP=TRUE -DCMAKE_DISABLE_FIND_PACKAGE_WebP_MUX=TRUE \
  -DCMAKE_DISABLE_FIND_PACKAGE_OpenJPEG=TRUE -DCMAKE_DISABLE_FIND_PACKAGE_ZLIB=TRUE \
  2>&1 | tee "$root/lept-configure.log"
 cmake --build "$root/lept" --target install --parallel 3 2>&1 | tee "$root/lept-build.log"
 lept_config=$(find "$root/lept" -name config_auto.h -print -quit)
 [[ -n "$lept_config" ]] || die 'missing Leptonica generated config'
 # Every enabled codec macro blocks. Evidence also preserved in configure log.
 if grep -E '^#define[[:space:]]+HAVE_LIB(JPEG|PNG|TIFF|GIF|WEBP|JP2K|Z)[[:space:]]+1' "$lept_config";then die 'codec unexpectedly enabled';fi
 cp "$lept_config" "$root/lept-config.h"
 # CI 52057423173 installed this target package, but the Emscripten sysroot-only
 # lookup did not include the private build prefix. Point at its config explicitly;
 # keep cross root modes ONLY (never widen to native host libraries).
 lept_dir="$prefix/lib/cmake/leptonica"
 for f in LeptonicaConfig.cmake LeptonicaConfig-version.cmake LeptonicaTargets.cmake LeptonicaTargets-release.cmake; do
  [[ -s "$lept_dir/$f" ]] || die "missing built Leptonica package file: $f"
 done
 [[ -s "$prefix/lib/libleptonica.a" && -s "$prefix/include/leptonica/allheaders.h" ]] || die 'incomplete target Leptonica install'
 printf 'Target package: %s\n' "$lept_dir"
 sha256sum "$lept_dir/LeptonicaConfig.cmake" "$lept_dir/LeptonicaTargets-release.cmake" "$prefix/lib/libleptonica.a"
 # Emscripten 3.1.38 defaults to x86 as a bitness hint; Tesseract treats that
 # as a native ISA and falsely accepted AVX2/AVX512/FMA in the failed run.
 # The documented processor override selects Tesseract's generic fallback.
 emcmake cmake -S "$TESS_SOURCE" -B "$root/tess" \
  -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_PREFIX_PATH="$prefix" -DCMAKE_BUILD_TYPE=Release \
  -DLeptonica_DIR:PATH="$lept_dir" -DCMAKE_FIND_ROOT_PATH="$prefix" \
  -DCMAKE_FIND_ROOT_PATH_MODE_PACKAGE=ONLY -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=ONLY -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=ONLY \
  -DCMAKE_FIND_USE_PACKAGE_REGISTRY=FALSE -DCMAKE_FIND_USE_SYSTEM_PACKAGE_REGISTRY=FALSE -DCMAKE_DISABLE_FIND_PACKAGE_PkgConfig=TRUE \
  -DEMSCRIPTEN_SYSTEM_PROCESSOR=wasm32 -DCMAKE_EXPORT_COMPILE_COMMANDS=ON \
  -DCMAKE_C_FLAGS="$flags" -DCMAKE_CXX_FLAGS="$flags" -DBUILD_SHARED_LIBS=OFF \
  -DOPENMP_BUILD=OFF -DBUILD_TRAINING_TOOLS=OFF -DBUILD_TESTS=OFF -DGRAPHICS_DISABLED=ON \
  -DENABLE_NATIVE=OFF -DENABLE_CCACHE=OFF -DENABLE_UNITY_BUILD=OFF -DENABLE_PRECOMPILED_HEADERS=OFF -DDISABLED_LEGACY_ENGINE=ON -DDISABLE_ARCHIVE=ON -DDISABLE_CURL=ON -DDISABLE_TIFF=ON \
  -DCMAKE_DISABLE_FIND_PACKAGE_TIFF=TRUE -DCMAKE_DISABLE_FIND_PACKAGE_LibArchive=TRUE \
  -DCMAKE_DISABLE_FIND_PACKAGE_CURL=TRUE 2>&1 | tee "$root/tess-configure.log"
 # Confirm the successful configure used our actual package, and didn't route
 # through a host fallback or host-native architecture flags before compiling.
 grep -Fx "Leptonica_DIR:PATH=$lept_dir" "$root/tess/CMakeCache.txt" || die 'wrong Leptonica config selected'
 grep -F 'CMAKE_SYSTEM_PROCESSOR=<wasm32>' "$root/tess-configure.log" || die 'wrong target processor'
 for feature in AVX AVX2 AVX512F AVX512VNNI FMA SSE4_1 NEON; do
  grep -Fx -- "-- HAVE_$feature: FALSE" "$root/tess-configure.log" || die "unexpected ISA feature: $feature"
 done
 [[ -s "$root/tess/compile_commands.json" ]] || die 'missing Tesseract compile inventory'
 if grep -E -- '(^|[[:space:]"\\])(-m(avx[^[:space:]"]*|sse[^[:space:]"]*|fma|fpu=[^[:space:]"]*|simd128|relaxed-simd)|-march=native|-mtune=native|-fopenmp-simd|-DHAVE_(AVX[^[:space:]"]*|FMA|SSE4_1|NEON)|-DOPENMP_SIMD)([[:space:]"\\]|$)' "$root/tess/compile_commands.json";then die 'host ISA or SIMD compiler flags in plain target';fi
 printf 'Verified target Leptonica config, generic wasm32, no host ISA or SIMD compile flags.\n'
 cmake --build "$root/tess" --target install --parallel 3 2>&1 | tee "$root/tess-build.log"
 tess_a=$(find "$prefix" -name 'libtesseract.a' -print -quit)
 lept_a=$(find "$prefix" \( -name 'liblept.a' -o -name 'libleptonica.a' \) -print -quit)
 [[ -n "$tess_a" && -n "$lept_a" ]] || die 'missing static archives'
 # No general SetImageFile/ProcessPages/codec API exported by our wrapper.
 # Emscripten3.1.38 emcc.py: ASSERTIONS disables import/export name minification.
 # Keep exact public symbols auditable; this assertion-enabled lab is not performance-certified.
 em++ $flags -I"$prefix/include" "$bridge" "$tess_a" "$lept_a" \
  -g2 -sASSERTIONS=1 -sMODULARIZE=1 -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 -sEXPORT_NAME=BookHavenRawOcr -sENVIRONMENT=worker \
  -sEXPORTED_FUNCTIONS='["_malloc","_free","_bh_ocr_init","_bh_ocr_recognize_gray","_bh_ocr_tsv","_bh_ocr_confidence","_bh_ocr_end"]' \
  -sEXPORTED_RUNTIME_METHODS='["FS","UTF8ToString"]' -sFORCE_FILESYSTEM=1 \
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sMAXIMUM_MEMORY=134217728 \
  -Wl,-Map,"$root/link.map" -o "$root/bookhaven-raw-$variant.js"
 llvm-nm --defined-only "$tess_a" "$lept_a" > "$root/archive-symbols.txt"
 llvm-objdump -h "$root/bookhaven-raw-$variant.wasm" > "$root/wasm-sections.txt"
 cp "$root/tess/config_auto.h" "$root/tess-config.h"
 if grep -E '^#define[[:space:]]+HAVE_(TIFFIO_H|LIBARCHIVE|LIBCURL)([[:space:]]+1)?$' "$root/tess-config.h";then die 'codec/archive/network unexpectedly enabled';fi
 # Final linkage should contain no external codec/archive routines or archives.
 if grep -Ei 'lib(png|jpeg|tiff|gif|webp|openjp2|archive|curl|zlib)\.a|png_(read|write)|jpeg_(read|write)|TIFFRead|WebPDecode|DGifOpen|opj_decode|archive_read' "$root/link.map";then die 'unexpected codec linkage';fi
 (cd "$root" && sha256sum "bookhaven-raw-$variant.js" "bookhaven-raw-$variant.wasm" > SHA256SUMS)
 # Presence of these evidence files is necessary but not sufficient; audit WASM imports/exports and prefix archive linkage independently.
 printf "%s\n" "Tesseract=$TESS_COMMIT" "Leptonica=$LEPT_COMMIT" "OCI=$OCR_OCI_DIGEST" > "$root/source-manifest.txt"
done
# Must rerun from fresh different absolute root and compare exact binary outputs.
echo 'LAB build produced candidates only; do not promote until independent linkage and parity tests pass.'
