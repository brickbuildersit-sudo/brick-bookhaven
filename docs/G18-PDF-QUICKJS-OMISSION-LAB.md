# G18 - isolated PDF.js scripting artifact omission, actual reader QA

Source baseline 8bec6667bd2ac9965855f1fb9b4c602f57cd94ca, canonical 70/100. G18 PARTIAL. No default vendor/engine change, official APK or production. Narrow goal: determine if standalone QuickJS scripting distribution files can be excluded from an experimental public vendor profile without disturbing actual graphic reader behavior. Current PDF.js loader sets isEvalSupported:false and enableXfa:false; this alone does not prove unreachable interpreter or CVE mitigation.

## Exact profile and controls

Pinned default public PDF.js v6.5.438, original public vendor lock 235 files, verified all original bytes. Two fresh isolated stage.py restorations independently checked and copied 233 exact retained members, no symlinks, no new runtime binaries. Omitted only:
- pdfjs/wasm/quickjs-eval.js 6,232 B SHA256 fe7930418e869791ce892567dbd0bc4698152b7e550b5cefa553992c56ddc325
- pdfjs/wasm/quickjs-eval.wasm 469,105 B SHA256 7bcacc9f22cacf7e9b23866d2a6d1639693d40c7f144e41b7c69ed37ba9cbe8f

Raw withheld bytes 475,337 B, NOT compressed APK reduction. Both upstream LICENSE_QUICKJS and LICENSE_PDFJS_QUICKJS notices retained, upstream component inventory unchanged in evidence (original tar provenance not rewritten). Deterministic PROFILE.json SHA256 ad47e81f0118e5e01fd9629e6f8dafaa2e2f7080d9502e866f872bd28e684217 in both stages; full retained inventories verified from pinned lock. Five exact negative controls on second disposable copy: reintroduce each excluded binary, alter PDF.js glue, alter one retained QuickJS license, alter profile manifest. Every case rejected; exact synthetic copies restored before final verification. No old file removed, no default lock/SBOM changed. Browser route has separate exact profile root, cannot fall back to original vendor. Control direct fetch of both original standalone assets HTTP200/200, omitted stage HTTP404/404; no content execution.

## Actual executable evidence

Windows Chrome 159.0.8154.113, existing Playwright 1.62.1 in isolated test workspace. reader-browser.cjs serves only local intercepted synthetic origin; actual app openPdfBlob, readPdfMetadata, PDF.js worker, mounted mountComicReader with explicit synthetic document port (not full import UI or native Android). Two original two-page PDFs, same visible drawing and text, one with Catalog OpenAction + JavaScript name tree + page open action + benign tiny link action. Positive PDF.js getJSActions Map oracle proves script marker present exactly in scripted fixture, absent in normal fixture. Script body only synthetic alert/marker URL to local intercepted origin. The test never invokes it. Browser target dialogs and all external requests tracked/aborted; marker route if called yields403.

Each profile read both PDFs via real PDF.js, extracted exact text BH QA page 1 / BH QA page 2, actual reader displayed page1 and user touch next page2 (2 profiles x 2 PDFs x 2 visible pages = 8 page renders), same dimensions 672x840 and exact RGBA hashes in every case:
- page1 3b09a2c919936139ea0a3e00b56f87a5c39d1a3a3e8ebb8e8f85abccef3c7466
- page2 b34b1f03a3c00966895d25eef6ca79cb9e675bb4378938a91083f60fee5a60ba
Normal fixture SHA71e5b49f1c721becc87a0ace6a0ecaa9859df8f5f1a217357c544403568846c5, scripted dc38a8e91416801d35aef9a178cc3ed36b0ed28f12fae58ca88a5e837561bf7b. Both arms each 88 intercepted reader requests, standalone QuickJS asset requests0, marker requests0, dialogs0, outside origin0, page errors0. Direct asset control after reader completed shows original 200/200, omission404/404 as expected. No network beyond controlled interceptor, no user books. Scoped proof of physical omission and tested rendering/non-execution, not global absence of scripting or full PDF format coverage.

Failed harness iterations preserved as learning: overlong text clipped at page width (shortened synthetic marker); getJSActions returns Map (JSON.stringify without conversion gave false negative), corrected positive explicit Map values; shared synthetic identity made previous reader page2 resume contaminate scripted test (unique exact source SHA and explicit initialPage=1). No runtime/parser behavior changed to pass. Portable Python runner import initially failed because script directory not on embedded interpreter search path; explicit file import fixed, five negative tests passed.

## Risk and integration boundary

Historical QuickJS OSV-2024-204, OSV-2024-207, OSV-2025-1018, OSV-2025-1039 remain exact register entries, source applicability not automatically resolved. The two exposed binary artifact files are physically absent only in this profile; no claim of transitive absence, absence of equivalent code in retained PDF parser, full malicious JavaScript/form/XFA non-execution, or CVE clearance in actual retail package. Preserve upstream evidence/component and notices. Do not remove original runtime or update default lock without independent verification of full PDF corpus: native/scanned/mixed OCR, forms/XFA policy, JPX/JBIG2/ICC/CMap/font fallbacks, damaged/truncated/hostile PDF, notes/copy selection, cold/cancel/resume, actual Android API26/35 and user build. Need validate actual distribution build excludes both files (ZIP headers, lock/SBOM and linked-component scope), source references/worker import graph and candidate full game with signed synthetic APK; no fallback. Other G18 gaps (codec versions, linked runtime, provenance/license complete, CVE applicability and reproducible actual distribution) unchanged.

## Reproduction

From repository root with exact public vendor tree reconstructed by tools/restore-public-vendor.py:
1. python labs/g18-pdf-scripting/stage.py --base BASE --out NEW_A
2. same command to NEW_B; python labs/g18-pdf-scripting/test-stage.py --base BASE --a NEW_A --b NEW_B
3. python labs/g18-pdf-scripting/stage.py --out NEW_A --verify-existing
4. Set BOOKHAVEN_TEST_VENDOR=BASE, BOOKHAVEN_OMITTED_VENDOR=NEW_A/vendor, BOOKHAVEN_LAB_CHROME=pinned executable; Node Playwright 1.62.1 is test dependency. node labs/g18-pdf-scripting/reader-browser.cjs.

No network restore or new WASM compile, no public binary publication. G18 remains PARTIAL, no score change.