# G18 native dependency remediation laboratory
Candidate under review: 85178e9f2ce6aac48c317c7b7806cb07948f2a1b.
No production edits, runtime replacement, release, push, or private files.

## A. RAR-only compile without bzip2 or zlib

Recommended: retain the same libarchive source version 3.8.12 (commit
68acf70c1fb6e490e45bbd0c29590945c29a069d) while excluding the external
compression backends. RAR and RAR5 source routines use __archive_crc32;
existing decoder code is internally implemented. This is a source
hypothesis until native and WASM fixtures prove compatibility.

Exact upstream published recipe: https://github.com/ttomohisa/wasm-zoo/blob/041f5fc1d0a6a78a5d1c589983aa0416c6a19584/builders/libarchive/scripts/build-full.sh
Docker build: https://github.com/ttomohisa/wasm-zoo/blob/041f5fc1d0a6a78a5d1c589983aa0416c6a19584/builders/libarchive/docker/Dockerfile
Emscripten6.0.6, commit ce75e06884093bcefb86a6b8fd56a5d62a4cc245.
Distributor provenance declares Docker image
emscripten/emsdk@sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef.
Verify platform/manifest and digest before use; this is a declared digest,
not an independent image pull/verification. Official source release:
https://github.com/libarchive/libarchive/releases/download/v3.8.12/libarchive-3.8.12.tar.gz
9,412,264 bytes, release asset SHA256
6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454.
Original recipe uses embuilder zlib+Bzip2 and -sUSE_ZLIB=1 -sUSE_BZIP2=1,
explicit ENABLE_ZLIB/BZip2 ON. Both can be removed from proposed profile.
CBZ/EPUB use fflate separately.

The attached build-rar-only-wasm.sh is a proposed derivative lab recipe.
It verifies exact source archive, keeps factory createLibarchiveCore,
MEMFS + FS/callMain, memory ceiling and worker API; removes ports,
disables other dependencies, compiles only bsdtar and records hashes.
Do not retain browser-full manifests for the rebuilt artifact.

Execution on prepared Docker CI job (manual, public inputs only):
1. Pull declared pinned image linux/amd64, inspect digest and toolchain
versions. If CMake/Ninja absent, fail BLOCKED; original Dockerfile installs
via apt. Create digest-pinned derived build image with exact reviewed
package versions/hashes, not floating apt. Obtain approval for CI jobs
that may consume storage/CPU or upload artifacts.
2. Fetch source outside container, verify SHA. Run rootless isolated
container, --network none --cpus 2 --memory 4g, timeout; read-only mount
archive/script, mount output parent writable. Example after verifying
image includes required tools:

    docker run --rm --platform linux/amd64 --network none --cpus 2 --memory 4g \
      -v "$PWD/libarchive-3.8.12.tar.gz:/inputs/libarchive.tar.gz:ro" \
      -v "$PWD/build-rar-only-wasm.sh:/inputs/build.sh:ro" \
      -v "$PWD/output-parent:/out" \
      emscripten/emsdk@sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef \
      bash /inputs/build.sh /inputs/libarchive.tar.gz /out/run-a

3. Repeat run-b, compare exact JS/WASM hashes. Audit linker map and
compile commands/config/symbols; ensure no bzip2/zlib ports, not merely
CMake flag. Rebuild static worker using exact candidate factory JS plus
existing separator/wrapper; do not swap only WASM and retain old glue.
Assert MAX_WASM cap2MiB; verify FS/callMain and no remote requests. New
manifest/SBOM reflects actual RAR-only profile and retained licenses.
4. Before adoption, strengthen all JS/native route and worker checks to
complete RAR4 signature 52 61 72 21 1A 07 00 or RAR5 52 61 72 21 1A 07 01 00.
Existing four byte prefix inadequate. Reject short/wrong signature,
extension, mismatched format before invoking WASM. A second stronger
option is explicit C wrapper using archive_read_support_format_rar +
archive_read_support_format_rar5 and archive_read_support_filter_none
rather than generic CLI auto-format/filter.
5. Reproduce public fixtures from exact source commit; existing
tests/r49/fetch-rar5-fixtures.py has pinned checksums. Test RAR4 stored
and compressed, RAR5 stored/compressed/solid, Unicode, JPEG/PNG +
ComicInfo, expected payloads SHA, no disk extraction. Negative links,
encryption, traversal, duplicate/aliased names, wrong format, bounds,
cancellation, no unauthorized network; CBZ/EPUB unaffected. Measure
time/memory and actual Android host behavior before adoption.
6. If no-codec build breaks supported RAR, rebuild with reviewed pinned
zlib1.4 and bzip2>=1.0.8 rather than default Emscripten ports. No compatible
updated binary currently established. Carry exact linked license notices.

## B. OCR retain PNG/JPEG input, remove unused native codecs

Keep v6.0.1 worker protocol and local model data.
Tesseract.js-core6.0.0 official gitHead
8135c61fadee753821cb6a9916e17e1309a6bbf7, fork Tesseract5.3.0 commit
5a21eebeacd77dd181eec17317de7e3a20b7b9fb. Exact scripts:
https://github.com/naptha/tesseract.js-core/blob/8135c61fadee753821cb6a9916e17e1309a6bbf7/build.sh
https://github.com/naptha/tesseract.js-core/blob/8135c61fadee753821cb6a9916e17e1309a6bbf7/build-with-docker.sh
The original script uses emscripten/emsdk:3.1.38, not a digest. Resolve
and verify digest before building; capture exact package versions. Source
build-scripts/var.sh sets BUILD_WASM=1 BUILD_SINGLE=0 and host CPU count;
cap jobs=2. Preserve normal LSTM SIMD and non-SIMD core .wasm(.js) pairs.
Core7.0.0 changes only Tesseract gitlink, leaves all eight native codec
gitlinks unchanged; upgrading npm major alone does not close G18.

Smallest compatible candidate: don't compile GIF/TIFF/WebP and disable
their find_package paths. Official Leptonica CMakeLists.txt at pinned
4af068b... supports LIBWEBP_SUPPORT=OFF, OPENJPEG_SUPPORT=OFF and disables
package discovery via CMAKE_DISABLE_FIND_PACKAGE_GIF=TRUE /
CMAKE_DISABLE_FIND_PACKAGE_TIFF=TRUE. Remove GIF/TIFF/WebP stale static
include/archive references in build-leptonica.sh and build.sh. Tesseract
fork CMakeLists supports DISABLE_TIFF=ON, DISABLE_ARCHIVE=ON,
DISABLE_CURL=ON, BUILD_TRAINING_TOOLS=OFF, GRAPHICS_DISABLED=ON.
Cross-compile package lookup to pinned prefix only; reject host libraries.
Preserve Tesseract fork custom API (e.g. SetImageFile behavior), worker
messages load/loadLanguage/initialize/setParameters/recognize, output TSV.
Keep PNG/JPEG and zlib for exact current Canvas fallback. Pin reviewed
compatible patched source versions for libpng, zlib1.4, JPEG, Leptonica,
and reassess openlibm/Tesseract. Do not assume latest versions are
compatible or safe without advisory review, rebuild and tests.
Potential alternative print-only PNG path with bounded downsampling,
avoids JPEG, but changes fallback quality and latency; not approved.

Repeat independent builds of both LSTM core variants, compare expected
hashes and export/linker maps, record SBOM + licenses incl IJG README,
openlibm mixed notices, all npm source-map constituents. Preserve fixed
spa/eng model bytes and licenses. User-generated bytes never go direct
to codec: currently app renders PDF to owned Canvas (cap3.8M pixels,
2600 edge), produces PNG or JPEG. Add tests proving worker receives only
generated raster, reject raw TIFF/WebP/GIF, bad worker action, external
URL, too-large, forged direct input, wrong MIME/magic. Ensure cancels on
model load/render and resumes at correct page. Test synthetic bilingual
OCR accents, columns, folios, blank pages, TSV layout/coordinates,
confidence, page count, progress, pause/resume, memory/time, zero network;
native physical Android both SIMD and nonSIMD runtime required. No
disabling existing OCR feature without explicit approval.

## Status

WASM build BLOCKED / NOT_RUN in inspected Dot cloud: emcc, Docker,
CMake, Ninja, Clang absent. No multiGB SDK installation. The standalone
recipe is syntax-checked only, no CI run. Native host test, if successful,
demonstrates the official libarchive source version without codec libraries,
not WASM/app/Android equivalence. G18 remains PARTIAL, no dependency
upgrade or security waiver.

## Observed native compatibility (not WASM)

Source tarball SHA verified as stated above. GCC Debian 14.2.0 and make -j2.
Build command from extracted source:

    ./configure --enable-shared --disable-static --disable-bsdcat --disable-bsdcpio --disable-bsdunzip --disable-xattr --disable-acl --without-zlib --without-bz2lib --without-libb2 --without-iconv --without-lz4 --without-zstd --without-lzma --without-cng --without-openssl --without-md --without-xml2 --without-xmllite --without-bsdxml --without-expat
    timeout 240 make -j2 libarchive.la bsdtar

config.h: HAVE_BZLIB_H/HAVE_LIBBZ2/HAVE_LIBZ/HAVE_ZLIB_H undefined.
ldd .libs/libarchive.so: only libc.so.6 and dynamic loader, no codec libraries.
Shared library SHA256
487e62f25833310aeb8024cd4b85add547b4f11d6caa95c66e0d7361c356955f;
bsdtar SHA256
3a60df8a10b611c7365cbad5112c5f6be5a974e799b54b2e6c7736c38c874ee7.
No native artifact is intended for delivery or installation.

Run attached native-rar-lab.py against exact extracted source and shared
library. It calls libarchive with explicit RAR/RAR5/filter-none, avoids
disk extraction and confirms 6 positive archives: RAR4 stored and
compressed (upstream mixed-symlink fixtures decoded in compatibility
mode only; unsafe links rejected independently), RAR5 stored, compressed,
multiple, and solid. 11 negative cases passed for links/encryption, fake
RAR prefix, wrapped gzip/bzip2, ZIP, and count/total/entry bounds (bounds
lowered deliberately, no bomb supplied). Expected RAR5 bytes compared to
upstream fixture formula; exact hashes of positive outputs recorded.
Native compatibility supports removal hypothesis, but actual WASM
build/toolchain, worker FS/callMain, full RAR-only acceptance and Android
still NOT_RUN. No claim of CVE remediation or G18 closure.

## Experimental CI integration and baseline calibration

Exact transferred public research artifacts verified: proposed build recipe ba087fb564fada516d9420313e8dad32c39b1ef46d5615b9a6274808c9728a28 (then added explicit link-command evidence and rejection), native fixture tool 07abd3077a24911f9742f35405a364982348b25591d91dd7e1c34c3a970939bb, plan e4d0c1fd150560494ce38fd648fc68c5015ce2d15e2b8fd8fe42d269c6ffa639. Downloaded exact source tarball SHA256 verified. Actual Chromium harness uses existing BookHaven `readRarEntries` + dedicated worker suffix (candidate factory prepended in test route), actual CBR import/IndexedDB decode: existing publicly restored binary calibrated 6 positive exact payload SHA (synthetic RAR4, CBR two PNG pages, four upstream RAR5), 10 negative rejection fixtures (links, encrypted, path traversal, duplicate, malformed, gzip/bzip2/ZIP wrapper), zero external requests and page errors. Existing binary size 789597 bytes. Runtime `bsdtar --version`: `bsdtar 3.8.12 - libarchive 3.8.12 zlib/1.3.2 bz2lib/1.0.6 libb2/bundled`. The runtime version marker conflicts with some nested provenance zlib1.2.12 source evidence; neither alone certifies exact complete linkage or removes the bzip2 risk. Candidate requires no zlib/bz2lib/libb2 version marker, no external port linkage command, and exact repeat build hashes. This calibration does NOT validate a rebuilt WASM.

A path-filtered public-only CI lab job is added: pinned image digest inspected after pull, exact official archive hash, no network during two bounded builds, no private credentials/sources/assets mounted, only synthetic public evidence hashes/config/version/results uploaded for 7 days. A missing tool or failed image/recipe fails the lab; no fallback unsafe unpinned tool installation, no product build or runtime substitution. G18 remains PARTIAL even if candidate passes until comprehensive licenses, provenance, Android behavior, supported complete formats and OCR codec remediation are verified. Existing malformed archive guard still only checks four-byte magic; complete RAR4/5 signature hardening separately required before adoption.

CI first run 52034161674 / job 160887469067: verified public archive and declared Docker digest on amd64, offline build stopped before any compilation with `BLOCKED: missing ninja`, exit2. Actual candidate WASM browser step skipped. Adapted recipe uses Ninja when installed or Unix Makefiles when the same pinned image already provides make; records tool version and actual verbose build/link output, no apt/network/floating package install. Same strict two-build comparison, codec guards and 6/10 real worker tests apply. Scope is a fresh bounded retry, not a claimed fix or new runtime.

Second pinned-image run 52034379046 / job 160888172182: source/image verified; Unix Makefiles fallback reached CMake toolchain try_compile probes; offline build exceeded 420s cap (exit124). No candidate WASM emitted, browser test skipped. Legacy calibration only. No runtime binary replaced or G18 points. Investigate toolchain detection before any further bounded trial.

Third CI run 52037491721 (job160898244917) triggered by README update before narrowing path filter: two offline pinned builds succeeded, cmp of JS/WASM succeeded; actual Chromium version guard failed at runtime bsdtar 3.8.12 - libarchive 3.8.12 libb2/bundled, with no zlib/bzip2 marker. Artifact17947169649 retained evidence zip SHA256 4119db29a4a4d377ade65bb271c5a68c90f34ae3ec68dd9b3f3d9293252d7442. Further fixtures were skipped; no runtime replacement.
Independent upstream source review identified that CMake ENABLE_LIBB2=OFF disables external/system libb2, but libarchive3.8.12 still intentionally builds its bundled BLAKE2 reference implementation for RAR5 integrity. Removing the integrity hash solely to suppress a version marker would reduce correctness/security. Tighten the candidate version to exact known value (no external codecs), not a broad waiver. Preserve upstream bundled copyright/license alternatives (CC0/OpenSSL/Apache2, choose Apache2 with notices if packaged). Source/link provenance already verifies no external codec libraries; full G18 licensing/provenance remains separate.
Exact independent patch sha256 a931711dee9507fa9db9b7de2e7e0fb23f7d3b3f9eb432f28081658031d8087d adds official RAR5 BLAKE2 fixture with expected payload hash and a bad-hash negative (only checksum changed, header CRC repaired). Actual native no-codec libarchive extracted good fixture (814 bytes, original CRC32 7e5ec49e, expected SHA256) and rejected bad checksum. Real legacy-browser calibration 7 positives/11 negatives PASS; strict candidate guard intentionally rejects legacy binary. Retry pinned public-only CI once, max 420s per build (840s total build bound), no runtime swap unless actual candidate passes and subsequent compatibility/security review. This is a hypothesis verified by upstream/native/legacy fixtures, not certification.

## Actual BookHaven game CBR comparison after successful independent matrix

Status: PASS bounded staged comparison, **no default runtime replacement**. Exact application source cb806d45c664388127056117502c160c4723c2e8, original worker Git blob 238034d8574ee030b35a777ba3460c837d9e05e4. Exact CI matrix f8eae384a1a1262e9735d81e5777732bce2709a4, run 52054797099, attempt 1. Two independent standard runners compiled identical public artifacts and actual browser verified 7 positive / 11 negative cases. ZIP A 298354B SHA256 469a5d900ced0cd1873dccf0e5d561a9f06da7e54d437ae74226c38c85880e73; ZIP B same length SHA256 c39af3babb62d8bbf8f8c67a4fede5b45ba0365d1e81dfe807e6696d71cea17a. Both exact locally materialized and verified four-member inventory: LICENSE 3089B SHA30e556b3959e3985d66efefec5eaac51d4995053caa1d3cffe6eb916f146f229, JS glue 78911B SHA755498b696656bd95b2365c1747abdc9dbb8225b2ee8715fb51e5a9d2abb50d8, WASM 659753B SHAefda416e35a3238698188806879ea22fb9978d28bdd5d712804a34abb8272ab8, manifest.json 826B with same commit, run, attempt, source/image/recipe and distinct slots. These are retained public laboratory artifacts, not distributor files.

Actual user-path comparison: original room, shelf, import input, library repository, IDB comic/cover stores, existing worker wrapper, actual graphical reader and gesture/button persistence. Only candidate staged HTTP worker factory and WASM resource differ. All other module and original worker-body bytes identical; synthetic placeholder art, no personal books/assets or network access. Original RAR4/RAR5 stored CBR fixtures created by game-fixtures.py, including same filename/title but separate RAR4 and RAR5 archive 71,304,204 and 71,304,145 bytes (~68MiB each), 4 non-image 17MiB stored entries plus two PNG pages. Both engines imported all four files; exact image payload hashes, dimensions, order, normalized embedded cover hashes and actual rendered RGBA match. Same-title chunk fingerprints, entry/incarnation and comic keys independent; first selected same-title page2 vs second page1 remained distinct on cold reload. RAR5 small page2 persisted. Traversal and duplicate path parser reject explicitly, actual negative imports did not add to shelf, no external origin/page errors. Original UI CBR close label differed from PDF/Text; first harness wrongly expected other label, then corrected and two full passes in opposite order passed.

Reproduction (only public pinned resources and synthetic inputs):

    python labs/rar-only-wasm/game-fixtures.py /new/fixture-directory
    BOOKHAVEN_LAB_CHROME=/path/to/chrome node labs/rar-only-wasm/game-cbr-compare.mjs legacy /fixture /restored-public-vendor /legacy-libarchive-dir /legacy-1.json
    BOOKHAVEN_LAB_CHROME=/path/to/chrome node labs/rar-only-wasm/game-cbr-compare.mjs candidate /fixture /restored-public-vendor /verified-matrix-A-dir /candidate-1.json
    # Repeat in order candidate then legacy to produce candidate-2, legacy-2 JSON.
    node labs/rar-only-wasm/compare-game-reports.mjs /compare.json /legacy-1.json /candidate-1.json /candidate-2.json /legacy-2.json

Exact sanitized report: docs/RAR-ONLY-GAME-COMPARE.json. The harness verifies candidate/legacy WASM SHA and candidate glue; file generator only emits synthetic bytes in new directory. Resource measurements are actual browser wall time for completed imports (including normal library path) and main JS heap snapshots; **not** WASM-worker peak/Android PSS or statistically robust performance. WASM decreases 789597 to 659753 bytes (-16.44%); wall times and main heap vary; comparable on this fixture set, no claim systematic speedup. Both samples use the same browser executable and same source/artifacts; A/B image equality is exact, not visual impression. Current large archive engine still reads archive file into memory and copies to workers; no claim streaming.

Provenance and license: upstream official libarchive v3.8.12 source tar SHA6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454, Emscripten 6.0.6 OCI digest sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef, build recipe SHA df868e4bee6651ec22ed114e4d2328e6acfe3a57a49c8a12e39a9f4de6ad8dc7. Actual CLI version bsdtar 3.8.12 - libarchive 3.8.12 libb2/bundled; independent matrix exact no zlib/bzip2 link flags and BLAKE2 checksum positive/negative. This reduces legacy codec dependency surface; does not prove no vulnerabilities. Retain upstream COPYING as candidate LICENSE (BSD-2-Clause family clauses), bundled BLAKE2 reference sources/notices (CC0/OpenSSL/Apache2 alternatives, choose compatible notice set) and verified linked Emscripten/Musl/LLVM/MIT/other third-party notices; a separate license supplement was recovered from exact upstream sources. Full linked-object license closure and CVE applicability still PARTIAL; do not reuse @wasm-zoo 0.3.4 distributor metadata for our derived build or assert identical licensing.

Next integration only after independent review: create candidate source-provenance entry (artifact SHA, precise upstream source/recipe/image and retained notices), update public vendor lock/restore and SBOM linked inventory atomically, generate worker from verified candidate glue plus exact existing wrapper body (do not swap only WASM/glue or claim distributor identity), update APK verifier/build hashes, rerun source/CI and all actual CBR/RAR4/5 including compressed/solid/BLAKE2, EPUB/CBZ/PDF unaffected and Android isolated lifecycle/resource benchmarks. Review linked license obligations and known CVE applicability before replacement. OCR remains separate known dependency risk. No APK, production, data, main or score changes; G18 PARTIAL.