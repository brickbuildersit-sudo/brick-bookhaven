# G15/G18 raw OCR mode, reproducibility and actual preparation laboratory

This is an isolated experimental source cut, **not a runtime replacement**. Official
R50.5 and the main branch are unchanged. G15/G18 remain PARTIAL; no points claimed.

## Reproducible candidate

Exact source f63c3f590937483cc520fa6f896c2578d9abe4cf, public
OCR workflow 52188635550 attempt 1. Two independent standard Ubuntu 24.04
jobs 161382835630 and 161382836018 build from the same pinned Tesseract and
Leptonica commits and OCI digest. Distinct clean outputs and toolchain caches,
offline build, 640-second container cap. Compare exact JS/WASM/licences
and source manifest, bind run identity and hashes before browser QA.

The prior exact raw binary and its replay scripts are immutable historical
evidence. It cannot handle PSM8 through its prior four-argument ABI. The
new source admits AUTO (3) and SINGLE_WORD (8), explicitly resets segmentation
on each recognition, rejects all other modes and passes only an opaque grayscale
raster to the local worker. It retains the 3.8 MP and 2600-pixel-edge bounds.
The worker checks both exact compressed model hashes, dimensions and mode;
the new browser probe tests an isolated folio 17, then ordinary AUTO again.
No guessed corrections to recognized words, no broad decoder API.

Syntax verified: Git Bash build recipe and both JS files; source verification
52188635561 and synthetic Android/public evidence 52188635578 both SUCCESS.
The two OCR builds and their new browser proof were still in progress at
this report. Artifact results must be verified separately.

## Actual user flow calibration (legacy engine)

Windows isolated Chromium Edge, fresh browser context, synthetic room assets,
actual game entry point, existing file input/import, IndexedDB, PDF.js,
reader and headphone preparation. The 7-page original synthetic fixture is
7,922,822 bytes, SHA-256 04f5be3ec226ee9bd380fcbe72f99b6bc39a26e1063a7e8c9da5c59c28a9feaf.

- Import did not create a preparation or start OCR.
- Prepare via the visible headphone button. Pause via visible button with
  page 1 committed. Cold reload and continue via the existing UI.
- Final durable record: done 7/7, native [1,5,7], OCR [2,4,6],
  blank [3], textPages [1,2,4,5,6,7], emptyPages 1, charCount 461.
- All sourcePage values 1–7 exact; first checkpoint document unchanged,
  last page contains its own original text. Folios 2,4,6 classified as
  page-number, not body. Prepared reader actually visible.
- Runtime errors and attempted external origins both empty. TTS audio
  playback and app-process kill not tested; this is browser cold reload.
- Actual legacy Spanish output was “pingúino” instead of “pingüino”.
  Different fixture render from prior single-page replay which produced
  “pinguino”. Do not normalize away either error. Compare candidate to
  ground truth and actual same fixture output, not a fabricated correction.

First attempt: actual import, pause/cold continuation/metadata assertions
passed, but forcing a click before the ready button became enabled resulted
in a reader visibility timeout. The corrected harness waits for actual
enabled state and clicks normally, then proved real prepared reader.

## Candidate next proof

The staged route injects `mode-engine.mjs` into the existing OCR session only
in this lab. Actual product source is unchanged. It uses an exact current
run A/B pair and the explicit two-mode worker. Cancel terminates the worker
and rejects a pending call; failure is separately reported. Run the same
fixture/UI:

```
node labs/ocr-raw-wasm/mode-game-prepare.mjs legacy PUBLIC_VENDOR - - REPORT
node labs/ocr-raw-wasm/mode-game-prepare.mjs folio PUBLIC_VENDOR SLOT_A SLOT_B REPORT
```

Use an isolated local pinned Chromium executable via BOOKHAVEN_LAB_CHROME,
no service workers, synthetic assets and external routes denied. The output
includes raw per-page structures and independently verified core hashes.
Only the actual new candidate result can establish parity. Full Android
runtime, actual native authority, larger documents, real PSS/latency,
ground-truth multi-corpus OCR and complete license notices remain outstanding.
No runtime change or public binary promotion.

## Verified results, same exact staged game

OCR CI 52188635550 **SUCCESS** all three jobs: A/B as named above and verify
161384704020. Binary exact match across fresh standard VMs, named ABI gate
and actual Chromium raw tests passed: explicit folio 17, AUTO reset,
12 raster/type rejects, six native guard rejects, six invalid mode rejects,
no external origins or page errors.

Candidate JS 130369 B:
85963d76f6f6aeba104e0edffd306e99eae9964a64836dae1e8790b5f10c4575.
WASM 1932725 B:
bacbdd8b9b3b0fd0f63ba519587702291f9da9a4fd6440874d2ae861d9a2a354.
GitHub artifact IDs A18007367497 B18008385343,
evidence A18007717049 B18008465290, browser QA18007861297.
ZIP hashes A f50ab25d4ddaf5525a8949b60ccecc45abdcb010e70813747fb75f331db6d7d9,
B 31d8f04a410752812a263829f7f3ef2c69b4aaaf56be8872f1fbd93f7aeded8a.
Exact A/B manifests and candidate output hashes verified locally.

Actual game staged candidate proved the same original fixture SHA,
headphone preparation with no eager OCR, paused after page 1, cold reload
and continuation, final actual visible transcription. Complete seven saved
document records and final metadata are **JSON-identical** to legacy result.
OCR confidence page 2/4/6 = 94/95/94, folio classification and original page
mapping exact; both have one error in 258 recognized characters
(99.61% on this tiny fixture, NOT general OCR accuracy). Shared output
“pingúino” remains wrong; neither implementation changes the recognized
word artificially. External origins and runtime errors empty.
Full UI fallback folio-call count not captured; explicit PSM8 exercised
in CI direct probe. No acoustic TTS or Android runtime claim.

Private evidence reports (synthetic only):
legacy 549d09153fb501dcebf96901c8b3e74bb14d9d341b030aef594d467bd6f825dc;
candidate 0b8499986337fdb496bab84b45017aacc49dc6c49493d6fc1ec6649daa227c84.
No release binary stored on this branch.

Link map A/B decompressed comparison: 1,821,264 bytes; only 9 lines differ
by randomized Emscripten temporary raw-bridge object path. Archive member
set identical, 425 entries across libleptonica.a, libtesseract.a,
libc++-noexcept.a, libc++abi-debug-noexcept.a, libc-debug.a,
libcompiler_rt.a, libdlmalloc.a, libnoexit.a and libstubs-debug.a. Exact
27 imports and 32 exports, only env and wasi_snapshot_preview1 modules.
Independent source and linked license closure review still required.
Build assertions enabled, not production performance target.
