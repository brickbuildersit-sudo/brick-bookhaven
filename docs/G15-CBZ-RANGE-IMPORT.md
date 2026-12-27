# G15 — bounded CBZ ZIP range import

Experimental branch only, not official R50.5. Native streaming, CBR/EPUB
and full mobile performance gate remain incomplete; no score change.

## Mechanism

The old browser import loaded the entire CBZ into a single Uint8Array,
then unzipSync inflated every selected entry before decoding each image.
The new zip-range-reader reads the end record and validates each central
and corresponding local header, exact filename, flags, method, bounds,
declared size/CRC and nonoverlapping ranges. It rejects duplicated names,
encrypted/multidisk/ZIP64/invalid entries, short reads and oversized pages.
Source contract is an exact asynchronous range (Blob adapter today), capped
at 4 MiB. A single selected entry is extracted at a time; DEFLATE is fed
4 KiB batches into pinned existing fflate Inflate with bounded output
and exact complete CRC/length. Metadata is accumulated separately; image
dimensions are decoded sequentially; original per-page Blobs and comic
index storage unchanged. No new dependency. Existing RAR parser and EPUB
path unchanged. Range cancellation and busy ownership are explicit;
existing local batch cancel behavior has not been changed (currently at
file boundary). The Android lab admission for >64MiB is not connected yet.

## Tests and actual user path

Unit: tests/r49/zip-range-reader.test.mjs 3/3 PASS (metadata parity, stored
and deflated output, range cap, malformed/encrypted/mismatch/truncated
archive, duplicate names, CRC and short-read rejection, foreign entry,
in-flight exclusivity and abort). Unit inflate uses a test codec; actual
browser test below uses pinned fflate.

Synthetic file generator labs/rar-only-wasm/make-cbz-range-fixture.mjs:
69,204,422 bytes (66 MiB); SHA-256
fcac4c966fb886f102c5503cbf53dfb191012908a2ab85a4f49bed192149b3d2.
Seven 1600x2400 RGB PNGs, distinct colors, reverse archive order,
stored + real DEFLATE and original ComicInfo. Portability of fixture
bytes depends on exact Node/zlib version (Node 24.24.0 tested).

Actual same Windows isolated Edge / Chromium browser, staged synthetic
room assets, exact same code except comic-library parser route: baseline
pre-cut d6d4bd33206c7baa6c19a3f28ac88f72b7a26829 vs new code.
Actual file input → importer → strict IDB shelf/cover → real visible
reader → pages 1–7 → close → cold reload → page 7. Both PASS.
All seven payload hashes, names, dimensions, order, cover hash,
seven distinct per-page pixels and chunk fingerprint identical.

| Metric (exploratory, not G14 acceptance) | Before | Final range |
| --- | ---: | ---: |
| Maximum Blob.arrayBuffer per read | 69,204,422 B | 4,194,304 B |
| Total Blob.arrayBuffer across import incl fingerprint | 138,408,844 B | 138,474,383 B |
| Actual import wall time including sampling | 4,113 ms | 3,099 ms |
| Browser-owned processes sampled | 9 | 9 |
| Sampled peak private bytes, sum | 941,461,504 | 897,212,416 |
| Sampled peak working set, sum | 1,000,640,512 | 901,861,376 |
| Concurrent createImageBitmap calls during import | 1 | 1 |

Windows process samples are only the isolated CDP browser process list,
not RSS/PSS on Android. Four vs three coarse samples; shared working-set
pages may be counted more than once. A preceding range run (before pure
selection/metadata extraction) also passed, ~4,147ms and 880MB private
peak. No statistically valid speedup claim. Browser heap samples do not
include native Blob allocations. No external network or page errors.

Original first fixture with uncompressed oversized first page had no
persisted embedded cover using the **old** importer (11+ MiB exceeds
existing cover limit). We did not change cover policy. New 66MiB fixture
uses a compact first page so valid cover parity can be tested; remaining
six pages preserve large archive. First version failure retained as
observation. The canonical CCN gate initially caught 18 in the new
coordinator; moved the cohesive pure selection and metadata use
case into helpers, CCN>15 now zero, then re-ran actual final range path.

Exact evidence SHA-256:
before 9f4c047ff38ee842706a58ce4b5648888599f2b5a60b5276e88380c69ff827a6,
range 9286c9d9c894fd9fd56e9b099c6f1fc3ef8c39f4cc16f798bf29762aa263e58f.
Both source code and synthetic fixture generator are versioned; no large
fixture or real files committed.

Next: native secure source range contract integration on Android with
same 66 MiB and many-page archive, actual cancel/owner close, stored
source and per-page on-demand access, measured PSS and bounded decoded
window (current vertical mode may display up to five), CBR/EPUB large
format parity, hostile decompression and release/licensing checks. G15
remains PARTIAL and G14 not certified.
