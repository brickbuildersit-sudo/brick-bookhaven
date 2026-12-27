# G18 public supply chain review
Reference: 85178e9f2ce6aac48c317c7b7806cb07948f2a1b. Review on
2026-12-27 UTC (26 December in Chile). **PARTIAL / not approved.** No private
APK, books, real credentials, signing assets or production endpoint accessed.
No vulnerability exploit, dependency upgrade or build of replacement codecs.
Public vendor restoration 235/235 passed; inventory 42 component rows, not a
claim of complete runtime linkage or license clearance.

## Evidence and reproduction

1. `python tools/restore-public-vendor.py --cache <existing-public-cache> --out <new-dir>`
2. `python tools/verify-linked-provenance.py --vendor <new-dir>`
3. To repeat source-map checks, additionally download the nine exact public
   tarballs listed (source + integrity) in PUBLIC-LINKED-PROVENANCE.json
   as <name>.tgz under a new isolated source-cache. The verifier checks the
   SHA-512 before reading. Supply `--source-cache <dir> --ocr-archive <public-cache>/tesseract.js-6.0.1.tgz`.
4. `python tools/test-linked-provenance.py <new-dir>`
5. `python tools/vendor-sbom.py --vendor <new-dir> --output public-runtime-sbom.cdx.json`
6. Obtain OSV-Scanner 2.2.4 Linux amd64 from
   https://github.com/google/osv-scanner/releases/tag/v2.2.4 and verify the
   release asset SHA-256 `7702cd1e5d9f5059dd9570f4ad967f27d3c5f5391b371ec937b384c238177f55`.
   `osv-scanner scan source -L public-runtime-sbom.cdx.json --no-resolve --no-call-analysis all --all-packages --format json --output osv.json`.
   Only public package metadata, never the private repository or APK.
7. For native sources: POST **public query objects only** from
   G18-OSV-PUBLIC-COMMIT-RESULTS.json (remove local 'component' descriptive
   field) as {"queries":[...]} to https://api.osv.dev/v1/querybatch.
   Preserve result, UTC and database date semantics. No immutable offline DB
   snapshot was available. Inspect the API's next-page indicator if present.

Actual scanner 2.2.4 (commit 8b6727b2c439cdea8bc3a033bf7c76d76cbaee08)
verified binary hash, 17 npm packages scanned, no reported advisories in
those 17. Scanner skipped non-PURL/CPE rows; do not extrapolate. Separate
OSV querybatch hit 64 advisory records across 17 public source/package
queries. Results may contain imperfect source-range matches or aliases;
empty query result is not absence of a CVE. A manual risk register includes
known misses (bzip2 and libwebp), and explicit applicability uncertainty.

## What was verified vs declared

- pdfjs-dist@6.5.438 npm registry gitHead
  0a4153349dc473ba950fc17941c5ca7eda43c1de; four WASM Git blob hashes exactly
  matched upstream release tree. PDF source history identifies OpenJPEG
  8314119... (2.5.4 source marker), PDFium JBIG2/CCITT subset bb1f9f71...
  and QuickJS 3d5e064... (2026-06-04 version marker). Wrapper histories
  establish source lineage, not independent reproduction of every compiler
  input. qcms wrapper 2ae4ee7 lock declares qcms 0.3.0 and wasm-bindgen
  0.2.100, but WASM producers says wasm-bindgen 0.2.126/rustc1.97.1; linked
  qcms version remains UNKNOWN, not promoted to 0.3.0. Exact renderer and
  fallback hashes retained in public lock.
- tesseract.js@6.0.1 official npm gitHead 9d9b666..., core 6.0.0 gitHead
  8135c61...; 12 source-map modules matched bytes of 9 upstream npm packages
  fetched with package-lock integrity. The worker embeds actual source maps
  in its public distribution. The exact core source tree has nine native
  gitlinks: Tesseract fork 5.3.0, leptonica 1.83.0, IJG JPEG 9a,
  giflib 5.1.4, libpng 1.6.38.git, libtiff 4.3.0, WebP 1.2.2,
  openlibm 0.8.0, zlib 1.2.12. Build scripts declare static codecs and
  Emscripten 3.1.38; WASM strings corroborate linked TIFF/PNG/Tesseract
  routines. These are known compiled source inputs, not per-object binary
  linkage proof. Core 7.0.0 changes Tesseract gitlink only, retains all eight
  other native gitlinks unchanged: **upgrading npm alone is inadequate**.
- Fixed spa/eng model compressed/uncompressed SHA-256 and embedded
  4.00.00alpha:synth20170629 lineage checked. Training source commit UNKNOWN.
- libarchive 3.8.12 manifest, nested SBOM, unsigned provenance statement,
  selected core JS/WASM digest subjects exactly agree. The factory prefix
  in prototype/rar-worker-r49.js equals the exact upstream JavaScript
  byte-for-byte (only separator then BookHaven wrapper). Nested zlib 1.3.2
  and bzip2 1.0.6 are declared by upstream distributor. Do not conflate this
  zlib with OCR's 1.2.12 or JS zlibjs 0.3.1.
- All four Liberation Sans TTF files report name table version 1.07.4.
  The exact accompanying license is GPL v2 with Liberation font exception
  and Red Hat terms, **not OFL**. Need preserve notices, verify corresponding
  font source/access obligations or deliberately substitute a supported OFL
  version and prove metrics/reader visual parity. ICC license CC0; Foxit and
  Adobe CMap notices retained; exact data/font source versions unknown.
- OCR distribution notices list only some of the nine source-map packages.
  Need include all required upstream notices, and linked C/C++ components'
  license texts (including IJG README, openlibm mixed notices and WebP PATENTS)
  in the approved distributed pack. Public source list alone does not
  establish compliance. No licensing assumptions about private art/fonts/audio.

## Safety findings and bounded next steps

**A. libarchive nested bzip2 1.0.6 / zlib 1.3.2.** bzip2 CVE-2019-12900
affected version; upstream 1.0.7/1.0.8 fixes
(https://sourceware.org/legacy-ml/bzip2-devel/2019-q2/msg00022.html,
https://sourceware.org/legacy-ml/bzip2-devel/2019-q3/msg00031.html).
zlib 1.3.2 is in CVE-2026-85091 range; upstream zlib 1.4 release fixes it
(https://github.com/madler/zlib/releases).
App CBR validation in prototype/comic-library.mjs and rar-reader-r49.mjs
currently tests only first **four** RAR bytes for local files; native Drive
path has stronger signature validation. Generic bsdtar list/extract uses
libarchive format/filter recognition. Dedicated worker/memory/timeout and
input size checks limit impact, but do not prove compression filter
unreachability. No direct app exploit demonstrated. Mitigation proposed:
enforce complete RAR4/5 signatures in every entrypoint including worker
before loading parser; reject non-RAR content and invalid short prefix
using synthetic negatives. Better: rebuild libarchive 3.8.12 or reviewed
newer source with updated zlib1.4 and bzip2 >=1.0.8, or remove unnecessary
bzip2/generic filters and enable RAR/RAR5-only with filter-none C API.
@wasm-zoo/libarchive latest currently still 0.3.4; no verified drop-in
patched package. Build free reproducible Emscripten pipeline with fixed
sources, SBOM and identical WASM/JS provenance. Acceptance: RAR4/5 stored,
compressed, solid samples; CBR images + ComicInfo, encrypted/link/traversal/
wrong-magic rejection; limits, cancel, memory/time, historical valid imports.
Do not ship or declare remediated until these pass on Android.

**B. OCR native codecs.** CVE-2023-4863 WebP 1.2.2 fixed1.3.2 per
https://chromium.googlesource.com/webm/libwebp/+/v1.3.2; CVE-2022-37434
zlib 1.2.12 fixed1.2.13 per https://github.com/madler/zlib/releases/tag/v1.2.13;
libpng recent memory issues, e.g. CVE-2025-64505, CVE-2025-64720 fixed1.6.51,
additional fixes 1.6.52+ and 1.6.56+ (do not regard minimum fix as complete;
https://github.com/pnggroup/libpng/security); libtiff 4.3.0 advisory records
include actual library functions (TIFFReadRGBATileExt CVE-2022-3970) and
standalone CLI TIFF tools; record these separately. Leptonica source
CVE-2026-137063 and other source matches require upstream verification and
updated commit, not automatic acceptance. Some zlib findings concern Perl,
Minizip or command-line utility, not known app paths, and one libpng advisory
is AArch64 NEON-specific; exclude only with final linkage/call evidence.

Current prototype/pdf-ocr.mjs renders PDF to bounded canvas (3.8 million
pixels, max edge2600), constructs its own PNG/JPEG data URL, converts to
byte array, transfers exclusively to owned local OCR worker. Fixed spa/eng
models, no external arbitrary image bytes intended. This reduces direct
malicious codec headers substantially; PDF input still hostile and the
encoder can produce adversary-influenced pixel data. No negative runtime
proof of input brand, no complete call/export graph, never claim WASM
makes bugs harmless. Test direct raw TIFF/WebP/GIF rejection and reject
non-canonical worker messages, ensure worker initialization only from
local verified models, capture own Canvas-produced payload signatures,
range/cancel/timeouts; exercise malformed document without sending private
books. Safer candidate: rebuild the existing Tesseract wrapper and both
SIMD/non-SIMD cores with pinned current patched native libraries (zlib1.4,
WebP >=1.3.2, libtiff >=4.7.2 with re-scan, latest reviewed libpng and
Leptonica commits). If PNG/JPEG-only input sufficient, compile out TIFF,
WEBP, GIF support rather than maintain unused codecs. Compare wording,
TSV/coordinates, left-right pages, accents, folios, cancellation/restart,
offline performance/memory across synthetic PDFs. Tesseract v7 alone
doesn't address linked codecs. ML Kit offline Android is candidate
alternative, not verified equivalent protocol or freely redistributable
offline packaging; don't swap casually or remove audiobook OCR.

**C. PDF.js codecs and QuickJS.** PDF.js 6.5.438 later than vendor patched
4.2.67 and 6.2.108 for GHSA-wgrm-67xf-hhpq and GHSA-hq66-cqwq-w95j
(https://github.com/mozilla/pdf.js/security/advisories).
App local-books.mjs passes isEvalSupported:false, enableXfa:false; native
CSP restricts scripts. The four OSS-Fuzz source matches for QuickJS remain
unknown applicability; PDF viewer scripting manager not used in source
path reviewed. Verify no QuickJS worker/WASM instantiation by actual
synthetic script-bearing PDF; only after parity tests consider removal of
unused scripting assets. Resolve qcms producer-vs-lock mismatch upstream.
Do not replace PDF codec stack until page rendering, OCR, copy-permission,
scanned/graphic text and CMap/font fallbacks pass.

**Gate remains blocked** by affected source components, unknown app
reachability, unresolved attribution/source versions, no complete
private APK inventory and no release-grade license clearance. No CVE
exemptions automatically approved; owner must decide any residual risk
after demonstrable mitigations. Preserve only public reports.

## Experimental integration and checkout integrity

Patch SHA256 e312ab3e311476b6ac95fdc02ed5f3b8c74c1493c8fa4d1a2f3f6c94a34bf3b3 verified and applied on adf4dac. Public vendor restore 235/235 from prior pinned input verified. On Legion, the provenance verifier first *failed* because `core.autocrlf` had converted the tracked embedded libarchive worker and PageFlip module from their canonical LF bytes to CRLF. Exact Git object mirror verified 4 PDF WASM, 2 OCR models, 4 font-version fields, archive factory and 5 altered-copy negative cases. Added narrowly scoped `.gitattributes` `text eol=lf` to those two byte-pinned modules; a fresh isolated Windows checkout-index with `core.autocrlf=true` produced exact Git object bytes (81641 and 44191), then restored only their local representation. `git diff --exit-code` for those two source files confirms no tracked content changes. Repeated linked verifier plus five negatives in the corrected Windows worktree: PASS. Source-map source tarballs not re-fetched locally; independent upstream evidence remains scoped. SBOM 42 rows / 9 dependency entries locally generated. CI uses public restoration plus verifier and negative tampering suite, no private artifact inspection or external runtime upload. No CVE-remediated binaries switched; gate18 PARTIAL until versions/provenance/licenses/applicability/remediation and full actual runtime metadata assessed. The public vulnerability report is evidence from independent scan, not zero-CVE certification.
