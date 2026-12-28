# G18 — reproducible raw OCR notice-bearing laboratory profile

Base 9ae9f1de44f967045cd5580d1d09f4234522ea52; canonical score 70/100.
G15/G18 remain PARTIAL. This patch adds only isolated stage and test source.
Official runtime, original public vendor lock, APK, main and RAR untouched.
No new compiler run, no binary committed, no release/distribution.

## Exact inputs and source provenance

Prior successful CI run 52188635550, source
f63c3f590937483cc520fa6f896c2578d9abe4cf, two independent A/B payload
hashes identical. The restore requires exact SHA-256 of five retained
ZIPs (A/B candidate, A/B build evidence, independent notice audit).
See OCR-DERIVED-PROFILE-LOCK.json for pins. Zip paths, duplicates, sizes,
CRC, exact membership and inner manifests checked before use.
The two map archives independently prove 425 identical pre-final
link member identities across 9 library archives. The independent source
ledger records 200 linked translation units and 465 total linked/header
source rows; exact notice ZIP includes 55 paths, including its checksums,
source records and conservative notices. This is not a final optimizer
reachability proof.

- Tesseract 5.5.6 exact fd17c671c51d6f752f5497345b8cd789297042a6,
  upstream Apache-2.0 and literal additional source notices.
- Leptonica 1.88.0 exact c493a776e6bc6cfb1d8d15152a0b74f3d15b33fd.
  BSD-2-Clause plus literal differing file notices. Built-in bitmap font
  header included; original bitmap-font source lineage remains UNKNOWN.
- Emscripten 3.1.38 exact source 9eff02bc816c50ab0e3b70a3bd5b72a8dc2893a2,
  OCI sha256:15d726ba7c5965f2f6dfb50da3e8c8d42ae06ac1e941c7a0df45711fce81f827.
  Actual map: libc++-noexcept19, libc++abi-debug-noexcept9, libc-debug176,
  compiler_rt18, dlmalloc1, noexit1, stubs-debug1, libleptonica75,
  libtesseract125. Preserve LLVM/MUSL/Emscripten original notices and
  secondary exact source records conservatively. Compiler-inlined header,
  compiler upstream Git revision, generated JS and final link source/license
  closure remain PARTIAL. RAR uses a distinct toolchain; no substitution.
- Both compressed model files exact hashes verified; retained original
  npm package origin, SHA512 and distributor Git b86746569320a6103cea84cc2b8d9ee74f0f45d3
  blobs. MIT declared by package metadata with no actual standalone license.
  Retain exact package metadata/README, upstream tessdata_best Apache-2.0
  license and evidence of upstream declaration, NOT invented MIT copyright
  or proof of actual quantization/training commit. Upstream lineage UNKNOWN.

## Restoration and guard

Public baseline restored 235/235 exact from pinned packages. Remove
all 13 old OCR paths, including the 2 models moved unchanged to ocr-raw/models.
Reconstruct 289 vendor files (293 paths incl derived lock, vendor lock,
linked provenance and CycloneDX SBOM). Both independent restores E/F were
byte-identical, also byte-identical vendor payloads to earlier C/D runtime
QA; E/F changes only model file attribution metadata. Generated lock preserves
verified npm model file source members and separate source-derived component.
Generated public-runtime.cdx.json: 31 unique components, 8 dependency rows;
remove 21 old OCR components and related edges; retain unrelated PDF/RAR/etc.
No external JPEG/PNG/TIFF/GIF/WebP/JP2K/zlib archive linked in raw map;
named stub functions and BMP/PNM/SPiX builtins still present. Only the
isolated source-derived stage excludes old OCR; the default remains affected.
No complete CVE, legal distribution or APK certification. Actual final SBOM
validated offline using CycloneDX 1.6 official schema and jsonschema 4.26.0:
SHA256 bom-1.6 3e92dddbc30cf7f6a02b80f0942b1a4cfd4fb1c26f1dfc4310afa9d613cafb93,
SPDX baa9d3bd1ed57b6751b0887edead6b5063ff53ff7429cf85d476c6c94af0166e,
JSF 8bae002c25e723db7ee1f26afde680ae1a2b1a8f6b4b4b0fd65dc3becb090aae
(official CycloneDX/specification 1.6 schema files, exact public bytes).

Runtime profile worker fetches glue and WASM through bounded exact-size
stream, hashes both before executing glue from a transient Blob URL and
instantiating the module. Fixed model compressed size/hash, then exact
decompressed byte count via bounded stream. Any initialization failure
permanently denies recognition in that worker generation. Lab worker only,
no default route, product feature flag or fallback introduced.

Actual Chromium 158.0.8127.0 (pinned @sparticuz/chromium from npm lock;
system Chromium launcher was incomplete): positive module initialization,
5 corrupt input classes (glue, WASM byte, short WASM, long WASM, model)
denied, no model read after core rejection, post-failure raw denied,
zero external requests. Seven restore tamper cases rejected: WASM,
source license, model provenance, SBOM, unrelated unchanged RAR WASM,
extra old OCR worker, notice ZIP identity. No retained payload changed.
Final stage E lock SHA256 b674717abb495951b4f9262f9cc050e7198075771519b1616fbaa9815bf5cefb,
vendor lock b3d96c2437a3a02643a40a5fe196fd64af5ae871e5baffa6a0b0a620602c797d,
provenance 4870b8893d337ce7f4efc220d704eab9078df541c4192b9c9af91a332e252a3c,
SBOM e6bbe92b69eba981fe8ed83e3dcbf2396c6fc7b0e9943d5f2fbb8867aa284ecd.

## Actual user flow

Same Linux Chromium, fresh separate browser contexts, same synthetic
room and exact 7-page PDF fixture (7,922,822 B)
c55d2950b5fd8882fd720a4ea7f7f2480ca49c3da091a753e7c0fc77c7aa71ed.
Legacy vs notice-bearing stage current real game: no OCR during import,
headphone preparation, pause after page1, reload/cold resume, source map
1..7, native1/5/7, OCR2/4/6, empty3, exact folios2/4/6 classified, last
page retained, prepared reader visible. All seven document JSON records
and final preparation metadata equal between profiles. Both Linux outputs
read "pinguino" rather than "pingüino" (same existing recognition error);
prior Windows result "pingúino" not the same rendered fixture. No general
accuracy claim. Runtime errors and attempted external origins empty.
The candidate actual route uses verified stage bytes only, no legacy OCR
in staged vendor. Evidence SHA256:
integrity 48c8bd00018c8a1b5770fd4a329c160fdf9bc7d098252342f937a2cd35d0185a,
candidate b690dd135b3e6d813ec3bc28c6cde8458871752c20d7b99b34cbb0a902ffbb5e,
legacy 3408e394750ac0ffac0d17522a0a0806935875623e3911752fdeb2ba65770396.
Actual Android/native-authority, PSS/p95, voice/acoustic, full corpus,
APK packaging and legal/advisory closure NOT_RUN for this cut. No score change.

## Reproduction

Use private retained exact A/B/evidence/notice ZIPs and verified public
vendor tree. No participant/user documents. Example:

    python labs/ocr-raw-wasm/restore-derived-profile.py --a A.zip --b B.zip --evidence-a EA.zip --evidence-b EB.zip --notices NOTICES.zip --base-vendor BASE --out NEW_STAGE

Repeat same command for second new output, then test-derived-profile.py
with same args plus --compare SECOND_STAGE. Verify existing with
--verify-existing. Set BOOKHAVEN_LAB_CHROME to pinned local executable
and run:

    node labs/ocr-raw-wasm/profile-browser-integrity.cjs NEW_STAGE REPORT.json
    node labs/ocr-raw-wasm/mode-game-prepare.mjs profile NEW_STAGE/prototype/vendor NEW_STAGE - PROFILE.json
    node labs/ocr-raw-wasm/mode-game-prepare.mjs legacy BASE - - LEGACY.json

Compare exact fixture SHA, docs and meta and preparedReader. Notice and
candidate ZIPs are authorized retained inputs; no public binary publication
or automatic rebuild. Keep G18 HOLD until provenance/review complete.

## Model origin follow-up and scoped historical risk review

Public path history for both fixed distributor models: b86746569320a6103cea84cc2b8d9ee74f0f45d3
(2023-08-21, "Added integerized versions of tessdata_best"). Exact
naptha tree pins tessdata_best Gitlink e9f15884bc503cf905c8a1dbbc9cb14458152628.
Upstream candidate eng blob 176dc3220de7db34d3b3aecbfa42043a6038348b
(15,400,601 bytes), spa blob 18ceb5679049d25f9e5486a1571359829530e7e0
(13,570,187 bytes), upstream LICENSE blob d9a10c0d8e868ebf8da0b3dc95bb0be634c34bfe
matches the retained Apache license (Git blob hash recomputed). Exact
build.sh calls scripts/gen-traineddata.js, absent from that tree.
Candidate source inputs INFERRED, actual historical conversion revision,
parameters and training origin UNKNOWN. No upstream weights downloaded
or regenerated; retained exact actual models inspected (synth20170629).
Do not treat package MIT declaration as training license or infer a
byte-identical conversion. Public source:
https://github.com/naptha/tessdata/tree/b86746569320a6103cea84cc2b8d9ee74f0f45d3
https://github.com/tesseract-ocr/tessdata_best/tree/e9f15884bc503cf905c8a1dbbc9cb14458152628

Existing 69 advisory rows reviewed by scope (not new full scan). 60
historical external OCR codec rows (libpng11, libtiff42, zlib6, WebP1)
excluded as external codec components of this exact raw OCR stage only
by A/B link-map and HAVE_LIB configuration; not global non-reachability.
Leptonica updated reachable component1, specific CVE applicability still
needs independent review. QuickJS packaged/app path UNKNOWN4, archive
zlib/bzip2 unchanged2, PDF.js reachable version later than known fixes2,
no exploitability assertion. Default runtime original register unchanged.
Source-only per-row evidence bundle SHA256
6829248a76a72bec1f9a959d23d90bb2eb39afbc4645dab36e9f26567d89a1dd.
No legal release clearance or G18 gate increase.

## Current provenance re-pin, no engine change

After default model lineage and training-state-only differential were independently verified, the previous stage lock's baseline provenance hash became stale. Explicit `--emit-lock` mode now permits a reviewed fresh candidate metadata lock (never silently overwrite), preserving the original five pinned A/B/evidence/notice ZIP inputs. Repeated exact restoration of 296 paths, 425 link-map members; adds independent model conversion and state-comparison JSON and exact upstream source license as additional stage evidence. Two full isolated stage restorations and nine tamper negatives PASS, including the added model differential evidence/license files. Candidate engine/glue and selected eng/spa gzip hashes unchanged, original audit ZIP unchanged, default runtime unchanged. Model quantization lineage proven for all non-training-state bytes; historical training and original quantizer command still UNKNOWN. Stage remains HOLD, no distribution/G18 score increase.
