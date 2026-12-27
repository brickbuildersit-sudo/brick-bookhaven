# G18 raw OCR candidate: exact independent replay

Source build workflow `52058341356` compiled public Tesseract/Leptonica target libraries, linked actual WASM and preserved artifact; its general import inventory step FAILED due minified module naming. No CI browser test ran. Exact artifact candidate/evidence independently recovered and pinned by SHA256 (candidate ZIP 8a7cc4eefa2cce8af0730eefa577417ff89cae66ae105ebcbcd8a44e9405648e; evidence ZIP b9448178e793db512fdce7dd4b01278b87aea5020b5280a9cbd52cf22ae65c79). Exact candidate-specific verifier mapped 27 imports and 12 exports, inspected dedicated Worker and actual linked archives, rejected tampered files. Static pin report reproduced hash 3e5a6554131819a36e306c170c5c3b2a6de5a210a20a70361a4af85929cd79a9. This does not replace a generic inventory policy. No external image codec linked; BMP/PNM/SPiX built-in decoder residual exists, not exposed by raw gray Worker interface. MEMFS/TTY/clock/env only under exact pinned Worker; glue has Node loader and unused lazy preload functions.

Actual isolated Windows Chrome (Playwright, existing local executable) launched using original byte-exact `browser.cjs`, `raw.worker.js`, reference.json extracted from Git blobs; exact OCR artifact and spa/eng traineddata gzip hashes verified. Windows launch adapter only supplies existing Chrome path instead of Linux Chromium package; all URL routing assertions unchanged, no service workers, external routes blocked. OS network namespace unavailable here; no external requests observed, not proof of process-wide OS network isolation. No Android or runtime integration.

| Fixture | Reference text exact | Expected text exact | Geometry exact |
|---|---|---|---|
|Spanish|yes|no (preexisting pinguino rather than pingüino)|no|
|English|yes|yes|yes|
|Two-page spread|yes|yes, left then right|yes|
|Color|yes|yes|yes|
|Blank|yes|yes, skipped|yes|

12 invalid input/encoded format cases rejected, 5 native bounds guards return -1, all raster bounds and region order assertions PASS, 7 expected synthetic local URL paths, 0 external observations / 0 page errors. Five regions engine latency 549–980ms single run; heap reported 48,365,568 bytes. Not p95, Android PSS, or compared throughput. Spanish geometric difference remains; do not assume cause from raster/font. Exact result SHA256 `2b738d8c00a5f7045a0dc8458e3bcd8a6842f79a972105738cb034e0a9633089`. Private durable artifacts retained. G18 PARTIAL: no production runtime swap, complete linked license closure/updated dependency advice must still be reviewed, geometry and actual integrated OCR path/device need validation; current retail OCR unchanged. No new build attempts.
